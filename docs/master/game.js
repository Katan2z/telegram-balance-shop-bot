const recipes=JSON.parse(document.querySelector('#recipes').textContent).recipes.filter(r=>!r.spicy&&!/остр|spicy|халапень/i.test(r.name+' '+JSON.stringify(r.assembly)))
function steps(r){
 const out=r.base?[{side:'base',ingredient:r.base}]:[]
 for(const [side,items] of Object.entries(r.assembly)){
  if(r.bread)out.push({side,ingredient:r.bread})
  out.push(...items.map(i=>({...i,side})))
 }
 return out
}
const $=id=>document.getElementById(id)
const names=[...new Set(recipes.flatMap(r=>steps(r).map(i=>i.ingredient)))].sort((a,b)=>a.localeCompare(b,'ru'))
if(!names.includes('Булочка Воппер'))names.push('Булочка Воппер')
const categories=[/Булочка|Тортилья/,/Котлета|Наггетсы/,/Соус|Майонез|Кетчуп/,/^Сыр /,/.*/]
const group=n=>categories.findIndex(re=>re.test(n))
const color=n=>/Томат|Кетчуп/.test(n)?'#eb4030':/брусника/.test(n)?'#a51a49':/свежий/.test(n)?'#c88cbd':/Огурцы/.test(n)?'#438737':/Салат/.test(n)?'#86bb35':/Чеддер|горчичный|4 Сыра/.test(n)?'#ffb11b':/Куриная|Наггетсы|хрустящий/.test(n)?'#c67221':group(n)===1?'#79391d':group(n)===0?'#eea044':'#ffe6ac'
const sideName={top:'Верх',bottom:'Низ',base:'Основа'}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const key=()=> 'bk8-master:'+player
let player=String(window.parent.userId || 'guest'),s,mode='learn',side='bottom',locked=0
function leaders(){
 return '<section class="leaders"><small>ИСПЫТАНИЕ · НА ЭТОМ УСТРОЙСТВЕ</small><h2>Личный рекорд</h2><p>'+(s.best?s.best+' очков · '+s.bestSeries+' заказов':'Заверши заказ в испытании, чтобы установить рекорд.')+'</p></section>'
}
function save(){try{localStorage.setItem(key(),JSON.stringify(s))}catch{$('warning').textContent='Хранилище недоступно. Прогресс только до закрытия страницы.'}}
function load(){
 try{s=JSON.parse(localStorage.getItem(key()))}catch{s=null}
 s??={lesson:0,best:0,points:0,series:0}
 mode=s.mode||'learn';side=s.side||'bottom'
 draw()
}
function start(next=false){
 if(!next){s.points=0;s.series=0}
 const test=mode==='test'
 const pool=recipes.filter(r=>r.id!==s.id||recipes.length===1)
 const r=test?pool[Math.floor(Math.random()*pool.length)]:recipes[s.lesson%recipes.length]
 Object.assign(s,{id:r.id,mode,phase:'play',index:0,errors:0,until:test?Date.now()+90000:null,side:'bottom'})
 side='bottom';save();draw()
}
const recipe=()=>recipes.find(r=>r.id===s.id)
function expired(){
 if(s.phase==='play'&&s.until&&Date.now()>=s.until){s.phase='timeout';save();draw();return true}
 return false
}
function pick(n){
 if(expired()||s.phase!=='play')return
 const list=steps(recipe()),want=list[s.index]
 if(want.ingredient!==n||(want.side!=='base'&&want.side!==side)){
  s.errors++;save();feedback('Не совсем! Попробуй ещё раз',false);return
 }
 s.index++
 if(s.index===list.length){
  s.phase='done'
  if(mode==='learn')s.lesson++
  else{
   s.series++;s.gain=100+(s.errors?0:25)+Math.min(50,(s.series-1)*10)
   s.points+=s.gain;s.newBest=s.points>s.best
   if(s.newBest){s.best=s.points;s.bestSeries=s.series}
  }
 }
 save();draw()
 feedback('✓ '+n+' '+(want.quantity||''),true)
}
function feedback(t,ok){
 const el=$('feedback');if(!el)return
 el.textContent=t;el.style.color=ok?'#29673e':'#bf2a17'
 el.animate?.([{transform:'translateY(3px)',opacity:.4},{transform:'none',opacity:1}],220)
}
function layer(n){
 return '<i style="--c:'+color(n)+'" class="layer g'+group(n)+'" title="'+esc(n)+'"></i>'
}
function board(r,list,done){
 const pile=pos=>list.filter(i=>i.side===pos).map(i=>layer(i.ingredient)).join('')
 if(done&&!r.base)return '<div class="stack">'+pile('bottom')+list.filter(i=>i.side==='top').reverse().map(i=>layer(i.ingredient)).join('')+'</div>'
 if(done)return '<div class="wrap">'+pile('top')+pile('bottom')+'</div>'
 const cell=pos=>'<button class="half '+(side===pos?'active':'')+'" data-side="'+pos+'"><b>'+sideName[pos]+'</b><div class="stack">'+pile(pos)+'</div></button>'
 return '<div class="board '+(r.base&&list.length?'tortilla':'')+'">'+cell('top')+cell('bottom')+'</div>'
}
const slots=['Сыр Пармезан','Сыр Чеддер','Лук хрустящий','Лук свежий (полукольца)','Огурцы маринованные','Салат Айсберг','Томат']
function bin(n){
 const label=n.replace(/^(Булочка |Соус |Котлета )/,'').replace(' (полукольца)','').replace('Огурцы маринованные','Огурцы').replace('Салат Айсберг','Айсберг').replace('Сыр ','').replace('с сыром Чеддер','С чеддером')
 return '<button data-item="'+names.indexOf(n)+'" aria-label="'+esc(n)+'" title="'+esc(n)+'">'+food(n)+'<span>'+esc(label)+'</span></button>'
}
function rail(type,title,items){
 return '<div class="rail '+type+'"><strong>'+title+'</strong>'+items.map(bin).join('')+'</div>'
}
function counter(r,list){
 const inGroup=g=>names.filter(n=>group(n)===g)
 const veg=slots.filter(n=>names.includes(n)).concat(names.filter(n=>group(n)>=3&&!slots.includes(n)))
 return '<div class="kitchen"><div class="back">'+rail('toast','Тостер',inGroup(0))+rail('sauce','Соусы',inGroup(2))+rail('veg','Начинки',veg)+'</div><div class="worktop">'+board(r,list,false)+'</div>'+rail('grill','Гриль',inGroup(1))+'</div>'
}
function food(n){
 const g=group(n),c=color(n)
 let shape=''
 if(g===0)shape=n==='Тортилья'?'<ellipse cx="50" cy="33" rx="43" ry="21" fill="#ffdf9a"/><path stroke="#d59255" stroke-dasharray="4 10" d="M22 30h55M30 40h45"/>':'<path fill="#ed9436" d="M7 39Q8 8 50 8T93 39Q50 54 7 39Z"/><path fill="#ffca68" d="M7 43Q50 54 93 43L89 53Q50 64 11 53Z"/><path stroke="#ffedb3" stroke-width="4" stroke-linecap="round" stroke-dasharray="3 12" d="M22 25Q50 5 78 25M32 31H70"/>'+(/Чеддер/.test(n)?'<path fill="#ffc012" d="M8 40H93L66 52Z"/>':'')
 if(g===1)shape=n==='Наггетсы'?[9,34,59].map((x,i)=>'<rect x="'+x+'" y="'+(22+i%2*9)+'" width="32" height="23" rx="10" fill="#efa830"/>').join(''):'<rect x="7" y="23" width="86" height="30" rx="15" fill="'+c+'"/><ellipse cx="50" cy="27" rx="43" ry="16" fill="'+(/Куриная/.test(n)?'#efac58':'#ae623d')+'"/><path stroke-width="4" stroke-linecap="round" d="M23 32l11-15M40 36l14-20M58 36l13-17M74 32l5-7"/>'
 if(g===2)shape='<path fill="#f3e5b6" d="M43 18L48 2H52L57 18Z"/><rect x="32" y="16" width="36" height="42" rx="9" fill="'+c+'"/><rect x="36" y="12" width="28" height="9" rx="3" fill="#54bfae"/><circle cx="50" cy="39" r="10" fill="ivory"/><path d="M50 32Q39 45 50 45Q61 45 50 32" fill="'+c+'"/>'
 if(g===3)shape=[0,7,14].map(y=>'<path transform="translate(0 '+y+')" d="M9 29L46 9L91 22L57 44Z" fill="'+c+'"/>').join('')
 if(g===4)shape=/Салат/.test(n)?'<path fill="#83ca42" d="M8 35Q0 16 24 20Q30 2 48 16Q70 0 75 20Q100 19 90 38Q86 55 65 49Q45 64 33 48Q13 55 8 35Z"/><path stroke="#e0f480" d="M50 51L23 28M50 51V24M50 51L76 30"/>':[27,52,73].map((x,i)=>'<circle cx="'+x+'" cy="'+(30+i%2*10)+'" r="17" fill="'+c+'"/><circle cx="'+x+'" cy="'+(30+i%2*10)+'" r="10" fill="'+(/лук/i.test(n)?'#fff1cd':'#ffffff44')+'" stroke="#fff4ba"/>').join('')
 if(n==='Лук хрустящий')shape=Array.from({length:14},(_,i)=>'<rect x="'+(12+i*17%70)+'" y="'+(18+i*11%31)+'" width="13" height="7" rx="3" fill="#d78a29" transform="rotate('+(i%3*35-35)+' 50 36)"/>').join('')
 return '<svg viewBox="0 0 100 64" aria-hidden="true"><ellipse cx="50" cy="55" rx="40" ry="6" fill="#47230b25"/><g stroke="#643319" stroke-width="2.4" stroke-linejoin="round">'+shape+'</g></svg>'
}
function ticket(r,list){
 const rows=list.map((item,i)=>{
  const heading=list[i-1]?.side!==item.side?'<h3>'+sideName[item.side]+'</h3>':''
  return heading+'<div class="portion"><span>'+ (i+1) +'</span><b>'+esc(item.ingredient)+'</b><em>'+esc(item.quantity||'')+'</em></div>'
 }).join('')
 return '<aside class="guide"><button data-act="hint" aria-expanded="'+!s.hideHints+'">'+(s.hideHints?'Показать рецепт ＋':'Рецептура <small>Свернуть −</small>')+'</button>'+
 (s.hideHints?'':'<div class="paper">'+rows+(r.base?'<p>Сложи тортилью конвертом.</p>':'')+'</div>')+'</aside>'
}
function draw(){
 const scroll=document.querySelector('.paper')?.scrollTop||0

 const root=$('game'),r=recipe()
 document.body.classList.toggle('playing',s.phase==='play')

 $('record').textContent='★ '+s.best
 if(!r||!s.phase){
 root.innerHTML=`<article class="welcome"><div class="lights" aria-hidden="true"></div><small>❄ ЗИМНЯЯ СМЕНА</small><h1>Бургер<br>мастер</h1><div class="hero"><div class="stack">${['Булочка','Котлета','Сыр Чеддер','Салат','Томат','Булочка'].map(layer).join('')}</div></div></article>
 <div class="options">
 ${[['learn','Обучение','С рецептом · без таймера'],['test','Испытание','90 секунд · на рекорд']].map(([k,a,b])=>`<button data-mode="${k}" class="choice ${mode===k?'active':''}"><b>${a}</b><span>${b}</span></button>`).join('')}
 </div><button class="main" data-act="start">▶ Играть</button>${leaders()}`
 return
 }
 const list=steps(r),done=s.phase==='done'
 const head=`<section><div class="line"><small>${mode==='learn'?'УРОК '+(recipes.indexOf(r)+1)+' / '+recipes.length:'★ '+s.points+' · СЕРИЯ '+s.series}</small><b id="time"></b><button data-act="exit">Выйти ×</button></div><h2>${esc(r.name)}</h2></section>`
 if(s.phase!=='play'){
 root.innerHTML=head+`<article><h2>${done?'Заказ готов! Отличная работа!':'Время вышло'}</h2>${done?board(r,list,true):''}
 ${mode==='test'?'<h2>'+(done?'+'+s.gain+' · ':'')+'Всего: '+s.points+'</h2><p>'+(done&&s.newBest?'Новый личный рекорд: ':'Рекорд: ')+s.best+'</p>':''}</article>
 <button class="main" data-act="${done?'next':'start'}">${done?'Следующий заказ':'Новая серия'} →</button>
 ${mode==='learn'?'<h2>Рецепт</h2><ol>'+list.map(i=>'<li>'+sideName[i.side]+' · '+esc(i.ingredient)+' '+esc(i.quantity||'')+'</li>').join('')+'</ol>':''}`
 return
 }
 root.innerHTML=head+`<div class="line"><progress value="${s.index}" max="${list.length}"></progress><b>${s.index}/${list.length}</b></div>
 <div id="feedback" aria-live="polite">${s.index?'Выбрано: '+sideName[side]:'Выбери половину на борту и нажми на продукт'}</div>
 <div class="station ${mode==='learn'&&!s.hideHints?'open':''}">
 ${mode==='learn'?ticket(r,list):''}
 ${counter(r,list.slice(0,s.index))}</div>`
 const paper=document.querySelector('.paper')
 if(paper)paper.scrollTop=scroll
 tick()
}
function tick(){
 if(s.phase!=='play'||!s.until||expired())return
 $('time').textContent=Math.ceil((s.until-Date.now())/1000)+' с'
}
$('game').onclick=e=>{
 const b=e.target.closest('button')
 if(!b||!$('game').contains(b)||expired())return
 const d=b.dataset

 if(d.act==='hint'&&mode==='learn'){s.hideHints=!s.hideHints;save();return draw()}
 if(d.item!=null){
  if(locked.item===d.item&&Date.now()<locked.until)return
  locked={item:d.item,until:220+Date.now()};pick(names[d.item]);return
 }
 if(d.act==='start'||d.act==='next')return start(d.act==='next')
 if(d.act==='exit'){s.phase=null;save()}
 if(d.mode)mode=d.mode
 if(d.side){side=s.side=d.side;save()}
 draw()
}

window.addEventListener('storage',e=>{if(e.key===key())load();})
setInterval(tick,250)
load()
