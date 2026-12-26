(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const connect = byId('connect'), print = byId('print'), disconnect = byId('disconnect');
  const message = byId('message'), verify = byId('verify'), confirm = byId('confirm');
  const report = byId('report'), copyResult = byId('copyResult');
  const supported = window.isSecureContext && !!navigator.bluetooth?.requestDevice && !!window.BK8Print;
  let session = null;
  let phase = 'idle';

  function log(line) {
    report.textContent += line + '\n';
    copyResult.textContent = '';
  }
  function resetReport() {
    report.textContent = '';
    log('BK8 Print / RP215 / 30×20 / TSPL');
    log('Web Bluetooth: ' + (supported ? 'есть' : 'недоступен'));
  }
  function state(kind, title, text) {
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
      state('error','Сбой передачи','Передача прервалась. Проверьте, вышла ли этикетка. Перед новым тестом перезапустите принтер, чтобы сбросить неполное задание.');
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
        state('idle','Нет связи','Команда отправлена, связь закрыта. Проверьте, вышла ли этикетка.');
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
      print.disabled = !verify.hidden;
      state('ok','Подключено','Проверьте выбранное устройство и ленту 30 × 20 мм. Нажмите кнопку для одной пробной этикетки.');
    } catch (error) {
      if (session === current) failed(error);
    }
  });
  print.addEventListener('click',async () => {
    if (phase !== 'ready' || print.disabled || (!verify.hidden && !confirm.checked)) return;
    const current = session;
    phase = 'printing';
    print.disabled = true;
    disconnect.hidden = verify.hidden = true;
    state('busy','Отправка','Не закрывайте вкладку. Отправляем одну этикетку.');
    try {
      await current.printOne();
      if (session !== current) return;
      phase = 'sent';
      print.hidden = true;
      disconnect.hidden = false;
      state('ok','Отправлено','Проверьте, вышла ли этикетка BK8 PRINT с рамкой. Если нет, сохраните диагностику. Для нового теста отключитесь и выберите принтер заново.');
    } catch (error) {
      if (session === current) failed(error);
    }
  });
  disconnect.addEventListener('click',() => {
    if (phase === 'printing') return;
    reset();
    state('idle','Нет связи','Принтер отключён. Для нового теста выберите устройство.');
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
    state('idle','Нет связи',attempted ? 'Связь закрыта. Проверьте этикетку перед повтором.' : 'Для проверки снова выберите принтер.');
  });
  resetReport();
  reset();
  if (!supported) {
    state('error','Нет доступа','На этой странице Bluetooth недоступен. Откройте ссылку в Google Chrome на Android, а не внутри Telegram.');
    connect.hidden = true;
  }
})();
