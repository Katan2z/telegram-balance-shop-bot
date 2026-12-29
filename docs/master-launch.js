(() => {
  const launch = document.getElementById('masterLaunch');
  const telegram = window.Telegram?.WebApp;
  function openGame() {
    if (document.getElementById('masterDialog')) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'masterDialog';
    dialog.innerHTML = '<button type="button">← Вернуться в BK8 Staff</button><iframe title="Бургер-мастер" src="master/index.html?v=1"></iframe>';
    dialog.querySelector('button').onclick = () => dialog.close();
    dialog.onclose = () => { dialog.remove(); launch.focus({preventScroll:true}); };
    document.body.append(dialog);
    dialog.showModal();
  }
  launch.onclick = openGame;
  if (new URLSearchParams(location.search).get('game') === 'master' && telegram?.initDataUnsafe?.user) {
    window.addEventListener('bk8:app-ready', async () => {
      try {
        const id = String(telegram.initDataUnsafe.user.id);
        if (!/^\d+$/.test(id)) return;
        const rows = await supabaseFetch('employee_profiles?activation_status=eq.active&telegram_id=eq.' + id + '&select=id&limit=1');
        if (rows?.length) openGame();
      } catch { /* The regular home entry remains available. */ }
    }, {once:true});
  }
})();
