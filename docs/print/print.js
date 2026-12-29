(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const connect = byId('connect'), print = byId('print'), disconnect = byId('disconnect');
  const message = byId('message'), verify = byId('verify'), confirm = byId('confirm');
  const report = byId('report'), copyResult = byId('copyResult');
  const params = new URLSearchParams(location.search);
  const productionMode = !!location.search;
  const requestedCount = Number(params.get('count') ?? 1);
  const canvases = [byId('labelPreview')];
  const supported = window.isSecureContext && !!navigator.bluetooth?.requestDevice && !!window.BK8Print;
  let session = null;
  let phase = 'idle';

  function drawLabel(canvas, product, dateLines) {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,240,160);
    ctx.fillStyle = '#111';
    ctx.textBaseline = 'top';
    if (!productionMode) {
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      ctx.strokeRect(11,11,218,138);
      ctx.textAlign = 'center';
      ctx.font = 'bold 25px Arial';
      ctx.fillText('BK8 PRINT',120,28);
      ctx.beginPath(); ctx.moveTo(27,67); ctx.lineTo(213,67); ctx.stroke();
      ctx.font = 'bold 23px Arial'; ctx.fillText('TEST',120,78);
      ctx.font = 'bold 18px Arial'; ctx.fillText('30 x 20 mm',120,112);
      return;
    }
    const cleanName = product.replace(/\s+/g,' ').trim();
    for (let size = 38; size >= 12; size--) {
      ctx.font = 'bold ' + size + 'px Arial';
      if (dateLines.some(line => ctx.measureText(line).width > 228)) continue;
      const lines = [];
      let line = '';
      for (const char of cleanName) {
        if (ctx.measureText(line + char).width > 228) {
          lines.push(line.trim());
          line = '';
        }
        line += char;
      }
      lines.push(line.trim(), ...dateLines);
      const step = Math.floor(148 / lines.length);
      if (step < size * 1.12) continue;
      lines.forEach((value,index) => ctx.fillText(value,6,6 + index * step));
      return;
    }
    throw new Error('Название продукта или даты не помещаются на этикетку 30 × 20 мм.');
  }
  function log(line) {
    report.textContent += line + '\n';
    copyResult.textContent = '';
  }
  function resetReport() {
    report.textContent = '';
    log('BK8 Print / RP215 / 30×20 / TSPL raster');
    log('Режим: ' + (productionMode ? 'этикетка продукта' : 'тестовая этикетка'));
    log('Web Bluetooth: ' + (supported ? 'есть' : 'недоступен'));
  }
  function state(kind,title,text) {
    byId('status').dataset.state = kind;
    byId('state').textContent = title;
    message.textContent = text;
    message.classList.toggle('error',kind === 'error');
    log(title);
  }
  function reset() {
    session?.close();
    session = null;
    phase = 'idle';
    print.hidden = print.disabled = disconnect.hidden = verify.hidden = byId('device').hidden = true;
    byId('countControl').hidden = true;
    byId('name').textContent = '';
    confirm.checked = false;
    connect.hidden = false;
    connect.disabled = !supported;
    byId('connectTitle').textContent = 'Выбрать принтер';
  }
  function failed(error) {
    const printing = phase === 'printing', choosing = phase === 'choosing';
    log(phase + ': ' + error.name);
    reset();
    if (choosing && (error.name === 'NotFoundError' || error.name === 'AbortError')) {
      state('idle','Нет связи','Принтер не выбран. Если его нет в списке, откройте подсказку ниже.');
      return;
    }
    const tips = {
      NotAllowedError:'Проверьте разрешение на Bluetooth для Chrome и этой страницы.',
      SecurityError:'Откройте ссылку напрямую в Chrome и разрешите доступ к Bluetooth.',
      NotSupportedError:'Не найден знакомый канал печати. Ничего не отправлено. Скопируйте диагностику ниже.',
      NotFoundError:'Chrome не нашёл доступный канал печати. Скопируйте диагностику ниже.',
      TimeoutError:'Принтер не ответил вовремя. Закройте другие программы печати и попробуйте снова.'
    };
    if (printing) {
      state('error','Сбой передачи','Передача прервалась. Проверьте, вышла ли этикетка. Не повторяйте задание, пока не проверите очередь принтера.');
    } else {
      state('error','Нет подключения',tips[error.name] || 'Не удалось подключиться. Проверьте Bluetooth и убедитесь, что принтер свободен.');
    }
    byId('details').open = true;
  }
  confirm.addEventListener('change',() => {
    print.disabled = phase !== 'ready' || (!verify.hidden && !confirm.checked);
  });
  connect.addEventListener('click',async () => {
    if (phase !== 'idle' || !supported) return;
    phase = 'choosing';
    resetReport();
    byId('details').open = false;
    connect.disabled = true;
    byId('connectTitle').textContent = 'Поиск…';
    state('busy','Поиск','Выберите свой принтер в списке Bluetooth. Печать пока не начнётся.');
    const current = BK8Print.createSession(navigator.bluetooth,log,() => {
      if (session !== current) return;
      if (phase === 'sent') {
        reset();
        state('idle','Нет связи','Команда отправлена, связь закрыта. Проверьте, вышли ли этикетки.');
      } else failed(new DOMException('Disconnected','NetworkError'));
    });
    session = current;
    try {
      await current.connect(name => {
        phase = 'connecting';
        byId('name').textContent = name || 'Без названия';
        byId('device').hidden = false;
        byId('connectTitle').textContent = 'Подключение…';
        state('busy','Подключение','Проверяем, доступна ли передача команд печати.');
      });
      if (session !== current) return;
      phase = 'ready';
      connect.hidden = true;
      verify.hidden = /RP[ _-]?215(?!\d)/i.test(byId('name').textContent);
      print.hidden = disconnect.hidden = false;
      byId('countControl').hidden = !productionMode;
      byId('count').value = String(requestedCount);
      print.textContent = productionMode ? 'Напечатать · ' + (requestedCount * canvases.length) + ' шт.' : 'Напечатать тестовую этикетку';
      print.disabled = !verify.hidden;
      state('ok','Подключено',productionMode
        ? 'Проверьте название продукта, срок годности и количество. Затем запустите печать.'
        : 'Нажмите кнопку для одной пробной этикетки BK8 PRINT.');
    } catch (error) {
      if (session === current) failed(error);
    }
  });
  byId('count').addEventListener('input',() => {
    const count = Number(byId('count').value);
    print.textContent = 'Напечатать · ' + (Number.isInteger(count) ? count * canvases.length : '…') + ' шт.';
    print.disabled = phase !== 'ready' || !Number.isInteger(count) || count < 1 || count > 100 ||
      (!verify.hidden && !confirm.checked);
  });
  print.addEventListener('click',async () => {
    if (phase !== 'ready' || print.disabled || (!verify.hidden && !confirm.checked)) return;
    const count = productionMode ? Number(byId('count').value) : 1;
    if (!Number.isInteger(count) || count < 1 || count > 100) {
      state('error','Неверное количество','Укажите от 1 до 100 этикеток.');
      return;
    }
    const current = session;
    phase = 'printing';
    print.disabled = true;
    disconnect.hidden = verify.hidden = true;
    state('busy','Отправка','Не закрывайте вкладку. Отправляем: ' + (count * canvases.length) + ' шт.');
    try {
      // Encode the whole set first; the RP215 transport allows only one send per session.
      if(productionMode) BK8Label.read(params).forEach(({product,rows},i)=>{
        const lines=rows.map(row=>row.label+': '+row.value);
        drawLabel(canvases[i],product,lines);
        if(canvases[i].info)canvases[i].info.textContent=lines.join('\n');
      });
      const parts = canvases.map(canvas => BK8Print.encodeRasterJob(canvas,count));
      const job = new Uint8Array(parts.reduce((sum,part) => sum + part.length,0));
      let offset = 0;
      for (const part of parts) {
        job.set(part,offset);
        offset += part.length;
      }
      await current.printOne(job);
      if (session !== current) return;
      phase = 'sent';
      print.hidden = true;
      disconnect.hidden = false;
      state('ok','Отправлено','Проверьте, вышли ли этикетки. Если нет, сохраните диагностику. Для нового задания отключитесь и выберите принтер заново.');
    } catch (error) {
      if (session === current) failed(error);
    }
  });
  disconnect.addEventListener('click',() => {
    if (phase === 'printing') return;
    reset();
    state('idle','Нет связи','Принтер отключён. Для нового задания выберите устройство.');
  });
  byId('copy').addEventListener('click',async () => {
    try {
      await navigator.clipboard.writeText(report.textContent);
      copyResult.textContent = 'Отчёт скопирован';
    } catch {
      copyResult.textContent = 'Выделите текст отчёта вручную или сделайте скриншот.';
    }
  });
  window.addEventListener('pagehide',() => {
    if (!session) return;
    const attempted = phase === 'printing' || phase === 'sent';
    reset();
    state('idle','Нет связи',attempted ? 'Связь закрыта. Проверьте этикетки перед повтором.' : 'Для проверки снова выберите принтер.');
  });
  resetReport();
  reset();
  try {
    if (!productionMode) {
      drawLabel(canvases[0]);
    } else {
      const labels = BK8Label.read(params);
      const batch = labels.length > 2;
      const list = byId('secondInfo');
      if (batch) {
        list.hidden = false;
        list.innerHTML = '<details><summary>Посмотреть сроки</summary></details>';
        byId('countTitle').textContent = 'Комплектов по ' + labels.length + ' шт.';
      }
      while (canvases.length < labels.length) {
        const second = document.createElement('canvas');
        second.width = 240;
        second.height = 160;
        second.setAttribute('aria-label','Вторая этикетка');
        canvases.push(second);
        if (!batch) byId('countTitle').textContent = 'Комплектов по 2 шт.';
      }
      byId('title').textContent = batch ? 'Комплект · ' + labels.length + ' шт.' : labels.length === 2 ? 'Два таймера' : 'Этикетка продукта';
      labels.forEach(({product,rows}, index) => {
        const lines = rows.map(row => row.label + ': ' + row.value);
        drawLabel(canvases[index],product,lines);
        const info = batch ? document.createElement('p') : byId(index ? 'secondInfo' : 'labelInfo');
        if (batch) list.querySelector('details').appendChild(info);
        info.hidden = false;
        info.innerHTML = '<strong></strong><span></span>';
        info.querySelector('strong').textContent = product;
        info.querySelector('span').textContent = lines.join('\n');
        canvases[index].info=info.querySelector('span');
        if (index && !batch) info.appendChild(canvases[index]);
      });
    }
  } catch (error) {
    byId('title').textContent = 'Не удалось подготовить этикетку';
    state('error','Ошибка данных','Проверьте сроки и количество в калькуляторе. ' + error.message);
    connect.hidden = connect.disabled = true;
    return;
  }
  if (!supported) {
    state('error','Нет доступа','На этой странице Bluetooth недоступен. Откройте ссылку в Google Chrome на Android, а не внутри Telegram.');
    connect.hidden = true;
  }
})();
