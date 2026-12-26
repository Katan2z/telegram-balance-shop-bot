/* One fixed, local TSPL test. Never send data to an arbitrary writable characteristic. */
(function (root) {
  'use strict';
  const short = id => '0000' + id + '-0000-1000-8000-00805f9b34fb';
  // Candidate printer transports, not a claim about a specific RP215 firmware.
  // https://github.com/bitbank2/Thermal_Printer/blob/master/src/Thermal_Printer.cpp
  // https://github.com/KevinGong2013/Printer
  const profiles = [
    ['49535343-fe7d-4ae5-8fa9-9fafd205e455','49535343-8841-43f4-a8d4-ecbe34729bb3'],
    [short('ff00'),short('ff02')],
    [short('ae30'),short('ae01')],
    [short('18f0'),short('2af1')],
    ['e7810a71-73ae-499d-8c15-faa9aef0c3f2','bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'],
    [short('ffe0'),short('ffe1')]
  ];
  const job = [
    'SIZE 30 mm,20 mm',
    'CLS',
    'BOX 10,10,229,149,2',
    'TEXT 48,28,"3",0,1,1,"BK8 PRINT"',
    'BAR 27,66,186,2',
    'TEXT 88,78,"3",0,1,1,"TEST"',
    'TEXT 60,112,"2",0,1,1,"30 x 20 mm"',
    'PRINT 1,1',''
  ].join('\r\n');

  function deadline(task, ms) {
    let timer;
    const timeout = new Promise((_,reject) => {
      timer = setTimeout(() => reject(new DOMException('Timeout','TimeoutError')), ms);
    });
    return Promise.race([task,timeout]).finally(() => clearTimeout(timer));
  }

  async function findChannel(server, log) {
    // Web Bluetooth only exposes permitted services. No scanning unrelated services.
    const services = await server.getPrimaryServices();
    log('Доступные профили: ' + (services.map(s => s.uuid).join(', ') || 'нет'));
    for (const [serviceId,writeId] of profiles) {
      const service = services.find(s => s.uuid === serviceId);
      if (!service) continue;
      const chars = await service.getCharacteristics();
      const writable = chars.filter(c => c.properties.write || c.properties.writeWithoutResponse);
      log('Запись: ' + (writable.map(c => c.uuid).join(', ') || 'нет'));
      const channel = writable.find(c => c.uuid === writeId);
      if (!channel) continue;
      // Prefer write-without-response when available: it avoids a BLE round trip per packet.
      if (channel.properties.writeWithoutResponse && channel.writeValueWithoutResponse) {
        log('Канал: ' + writeId + ' (быстрая запись без ответа)');
        return {write: bytes => channel.writeValueWithoutResponse(bytes), fast: true};
      }
      if (channel.properties.write && channel.writeValueWithResponse) {
        log('Канал: ' + writeId + ' (запись с ответом)');
        return {write: bytes => channel.writeValueWithResponse(bytes), fast: false};
      }
    }
    throw new DOMException('No supported printer channel','NotSupportedError');
  }

  function encodeRasterJob(canvas, count) {
    if (!canvas || canvas.width !== 240 || canvas.height !== 160 ||
        !Number.isInteger(count) || count < 1 || count > 100) {
      throw new RangeError('Для RP215 нужны этикетка 30 × 20 мм и от 1 до 100 копий.');
    }
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Не удалось прочитать макет этикетки.');
    const pixels = context.getImageData(0, 0, 240, 160).data;
    const raster = new Uint8Array(30 * 160).fill(255);
    for (let i = 0; i < 240 * 160; i++) {
      if (pixels[i * 4] < 160) raster[i >> 3] &= ~(128 >> (i & 7));
    }
    const encoder = new TextEncoder();
    const prefix = encoder.encode('SIZE 30 mm,20 mm\r\nCLS\r\nBITMAP 0,0,30,160,0,');
    const suffix = encoder.encode('\r\nPRINT 1,' + count + '\r\n');
    const job = new Uint8Array(prefix.length + raster.length + suffix.length);
    job.set(prefix, 0);
    job.set(raster, prefix.length);
    job.set(suffix, prefix.length + raster.length);
    return job;
  }

  function createSession(bluetooth, log, onDisconnect) {
    let device, write, used = false, closed = false, started = false;
    function close() {
      closed = true;
      write = null;
      if (!device) return;
      device.removeEventListener('gattserverdisconnected', lost);
      if (device.gatt?.connected) device.gatt.disconnect();
    }
    function lost() {
      close();
      onDisconnect(used);
    }
    function checkConnection() {
      if (closed || !device?.gatt?.connected) throw new DOMException('Disconnected','NetworkError');
    }
    async function connect(onSelected) {
      if (closed || started) throw new DOMException('Start a new session','InvalidStateError');
      started = true;
      try {
        // Must run in the click handler. Printer BLE names vary, sometimes even missing.
        device = await bluetooth.requestDevice({acceptAllDevices:true, optionalServices:profiles.map(p => p[0])});
        if (closed) throw new DOMException('Cancelled','AbortError');
        if (!device.gatt) throw new DOMException('No GATT','NotSupportedError');
        onSelected(device.name || '');
        device.addEventListener('gattserverdisconnected',lost);
        const pending = device.gatt.connect();
        pending.then(server => { if (closed && server.connected) server.disconnect(); }, () => {});
        const server = await deadline(pending,15000);
        checkConnection();
        log('GATT: подключено');
        const channel = await deadline(findChannel(server,log),12000);
        checkConnection();
        write = channel;
      } catch (error) {
        close();
        throw error;
      }
    }
    async function printOne(payload) {
      checkConnection();
      if (!write || used) throw new DOMException('Already attempted','InvalidStateError');
      used = true;
      const bytes = payload instanceof Uint8Array ? payload : new TextEncoder().encode(job);
      let sent = 0;
      let packetSize = write.fast ? 180 : 20;
      try {
        // Larger no-response packets reduce BLE overhead. Fall back to the safe
        // default ATT payload only when the first packet is rejected as too large.
        while (sent < bytes.length) {
          checkConnection();
          const packet = bytes.slice(sent,sent+packetSize);
          try {
            await deadline(write.write(packet),5000);
          } catch (error) {
            if (sent === 0 && packetSize > 20 && error.name === 'InvalidModificationError') {
              packetSize = 20;
              log('Принтер ограничил размер пакета; используем совместимый режим.');
              continue;
            }
            throw error;
          }
          sent += packet.length;
        }
        checkConnection();
      } catch (error) {
        close();
        throw error;
      } finally {
        log('Передано байт: ' + sent + '/' + bytes.length);
      }
    }
    return {connect,printOne,close};
  }
  if (typeof module !== 'undefined') module.exports = {createSession,encodeRasterJob};
  else root.BK8Print = {createSession,encodeRasterJob};
})(globalThis);
