(() => {
  const launch = document.getElementById('masterLaunch');
  const telegram = window.Telegram?.WebApp;
  const board = document.querySelector('#masterBoard div');
  const refresh = document.querySelector('#masterBoard button');
  async function loadScores(){
    if(refresh.disabled)return;
    refresh.disabled=true;
    try {
      const scores=await supabaseFetch('bot_settings?key=like.bk8master1-*&select=key,value');
      const rows=[];
      for(const row of scores){
        try{
          const id=Number(row.key.slice('bk8master1-'.length));
          const {points,orders}=JSON.parse(row.value);
          if(Number.isSafeInteger(id)&&id>0&&Number.isSafeInteger(points)&&points>0&&Number.isSafeInteger(orders)&&orders>0)
            rows.push({id,points,orders});
        }catch{/* ignore invalid entries */}
      }
      const profiles=rows.length?await supabaseFetch('employee_profiles?activation_status=eq.active&select=id,full_name,telegram_id'):[];
      const people=new Map(profiles.map(p=>[Number(p.id),p]));
      const sorted=rows.filter(x=>people.has(x.id)).sort((a,b)=>b.points-a.points||a.id-b.id);
      board.replaceChildren();
      if(!sorted.length)board.textContent='Пока нет результатов. Пройди испытание и нажми «В рейтинг».';
      let rank=0;
      sorted.forEach(({id,points,orders},i)=>{
        if(points!==sorted[i-1]?.points)rank=i+1;
        const person=people.get(id);
        const line=document.createElement('div');
        if(String(person.telegram_id)===window.userId)line.className='mine';
        const title=document.createElement('span'),score=document.createElement('b');
        title.textContent=rank+'. '+person.full_name;
        score.textContent=points+' очк. · '+orders+' зак.';
        line.append(title,score);board.append(line);
      });
    }catch{board.textContent='Не удалось загрузить рейтинг. Нажми «Обновить».'}
    finally{refresh.disabled=false}
  }
  refresh.onclick=loadScores;
  loadScores();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadScores()});
  function openGame() {
    if (document.getElementById('masterDialog')) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'masterDialog';
    dialog.innerHTML = '<button type="button">← Вернуться в BK8 Staff</button><iframe title="Бургер-мастер" src="master/index.html?v=2"></iframe>';
    dialog.querySelector('button').onclick = () => dialog.close();
    dialog.onclose = () => { dialog.remove(); launch.focus({preventScroll:true}); loadScores(); };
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
