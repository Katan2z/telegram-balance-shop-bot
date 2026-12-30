function amount(item){
 const q=item.quantity||''
 const m=q.match(/^(\d+) (?:шт|ломтик|пал|наж|лож|оборот)/)||q.match(/\((\d+) оборот/)
 return m?Number(m[1]):1
}
function portions(r){
 return steps(r).flatMap(x=>Array.from({length:amount(x)},(_,i)=>({...x,part:i+1,total:amount(x)})))
}
function undo(){
 if(s.phase!=='play'||!s.built.length)return
 const last=s.built.pop()
 s.index=s.built.length
 if(last.side!=='base')side=s.side=last.side
 save();draw()
}
function handoff(){
 if(expired()||s.phase!=='play')return
 if(s.index!==portions(recipe()).length){feedback('Заказ ещё не собран',false);return}
 s.phase='done'
 if(mode==='learn')s.lesson=recipes.findIndex(r=>r.id===s.id)+1
 else{
  if(!s.errors)s.perfect++
  s.series++;s.gain=100+(s.errors?0:25)+Math.min(50,(s.series-1)*10)
  s.points+=s.gain;s.newBest=s.points>s.best
  if(s.newBest){s.best=s.points;s.bestSeries=s.series;s.bestPerfect=s.perfect}
 }
 save();draw()
}
function pick(n){
 if(expired()||s.phase!=='play')return
 const list=portions(recipe())
 const want=list.filter(x=>x.side==='base'||x.side===side).slice(s.built.filter(x=>x.side==='base'||x.side===side).length)[0]
 if(!want||want.ingredient!==n){
  s.errors++;save();feedback(!want?'Эта половина собрана.':'Не совсем! Попробуй ещё раз',false);return
 }
 s.built.push(want);s.index++
 save();draw()
 const portion=want.total>1?want.part+' из '+want.total:want.quantity||''
 feedback(s.index===list.length?'Всё на месте! Отдай заказ.':'✓ '+n+' '+portion,true)
}
function monitor(r){
 return '<section class="monitor"><div><small>ЗАКАЗ № '+String(s.number).padStart(3,'0')+'　/　'+(mode==='learn'?'ОБУЧЕНИЕ':'СЕРИЯ '+s.series)+'</small><h2>'+esc(r.name)+'</h2></div><b id="time">∞</b><button data-act="exit">Выйти</button></section>'
}
const recipes=JSON.parse(document.querySelector('#recipes').textContent).recipes.filter(r=>!r.spicy&&!/остр|spicy|халапень/i.test(r.name+' '+JSON.stringify(r.assembly)))
function steps(r){
 const out=r.base?[{side:'base',ingredient:r.base}]:[]
 for(const [side,items] of Object.entries(r.assembly)){
  if(r.bread)out.push({side,ingredient:r.bread})
  out.push(...items.map(i=>({...i,side,quantity:i.alternative&&s.turns?i.alternative:i.quantity})))
 }
 return out
}
const $=id=>document.getElementById(id)
const names=[...new Set(recipes.flatMap(r=>[r.base||r.bread,...Object.values(r.assembly).flat().map(i=>i.ingredient)]))].filter(Boolean).sort((a,b)=>a.localeCompare(b,'ru'))
if(!names.includes('Булочка Воппер'))names.push('Булочка Воппер')
const categories=[/Булочка|Тортилья/,/Котлета|Наггетсы|Стрипсы|Креветки|Картофель фри/,/Соус|Майонез|Кетчуп/,/^Сыр /,/.*/]
const group=n=>categories.findIndex(re=>re.test(n))
const color=n=>/по схеме/.test(n)?'#74797c':/Белые грибы/.test(n)?'#b68d50':/Бургер|Гриль/.test(n)?'#ed9441':/Креветки/.test(n)?'#fa8c61':/Томат|Кетчуп/.test(n)?'#eb4030':/брусника/.test(n)?'#a51a49':/свежий/.test(n)?'#c88cbd':/Огурцы/.test(n)?'#438737':/Салат/.test(n)?'#86bb35':/Чеддер|горчичный|4 Сыра/.test(n)?'#ffb11b':/Куриная|Наггетсы|хрустящий/.test(n)?'#c67221':group(n)===1?'#79391d':group(n)===0?'#eea044':'#ffe6ac'
const sideName={top:'Верх',bottom:'Низ',base:'Основа'}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const key=()=> 'bk8-shift3:'+player
let player=String(window.parent.userId||'guest'),s,mode='learn',side='bottom',locked=0
function leaders(){
 return '<section class="leaders"><small>ИСПЫТАНИЕ</small><h2>Мой рекорд: '+s.best+'</h2>'+publish()+'</section>'
}
function publish(){
 return s.bestSeries&&player!=='guest'?'<button data-act="publish">В рейтинг · '+s.best+' очков</button><p>Подтверди результат в чате бота.</p>':''
}
function save(){try{localStorage.setItem(key(),JSON.stringify(s))}catch{$('warning').textContent='Хранилище недоступно. Прогресс только до закрытия страницы.'}}
function load(){
 try{s=JSON.parse(localStorage.getItem(key()))}catch{s=null}
 s??={lesson:0,best:0,points:0,series:0}
 mode=s.mode||'learn';side=s.side||'bottom'
 draw()
}
function start(next=false){
 if(!next){s.points=0;s.series=0;s.perfect=0}
 const test=mode==='test'
 const pool=recipes.filter(r=>r.id!==s.id||recipes.length===1)
 const r=test?pool[Math.floor(Math.random()*pool.length)]:recipes[s.lesson%recipes.length]
 Object.assign(s,{id:r.id,mode,phase:'play',number:(s.number||100)+1,built:[],index:0,errors:0,until:test?Date.now()+90000:null,side:'bottom'})
 side='bottom';save();draw()
}
const recipe=()=>recipes.find(r=>r.id===s.id)
function expired(){
 if(s.phase==='play'&&s.until&&Date.now()>=s.until){s.phase='timeout';save();draw();return true}
 return false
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
 if(!r.assembly.top)return '<div class="board single"><button class="half active" data-side="bottom"><b>'+(r.base?'Ролл':'Роял Фри')+'</b><div class="stack">'+pile('bottom')+'</div></button></div>'
 const cell=pos=>'<button class="half '+(side===pos?'active':'')+'" data-side="'+pos+'"><b>'+sideName[pos]+'</b><div class="stack">'+pile(pos)+'</div></button>'
 return '<div class="board '+(r.base&&list.length?'tortilla':'')+'">'+cell('top')+cell('bottom')+'</div>'
}
const slots=['Сыр Пармезан','Сыр Чеддер','Лук хрустящий','Лук свежий (полукольца)','Огурцы маринованные','Салат Айсберг','Томат']
function bin(n){
 const label=n.replace('Картофельная','Картоф.').replace('Котлета Рыбная (пополам)','Рыба ½').replace('Лук хрустящий','Хруст. лук').replace('Лук свежий (полукольца)','Свеж. лук').replace('Грибы жареные','Грибы').replace(/^(Булочка |Соус |Котлета )/,'').replace(' (полукольца)','').replace('Огурцы маринованные','Огурцы').replace('Салат Айсберг','Айсберг').replace('Сыр ','').replace('с сыром Чеддер','С чеддером')
 return '<button data-item="'+names.indexOf(n)+'" aria-label="'+esc(n)+'" title="'+esc(n)+'">'+food(n)+'<span>'+esc(label)+'</span></button>'
}
function rail(type,title,items){
 return '<div class="rail '+type+'"><strong>'+title+'</strong>'+items.map(bin).join('')+'</div>'
}
function counter(r,list){
 const inGroup=g=>names.filter(n=>group(n)===g)
 const veg=slots.filter(n=>names.includes(n)).concat(names.filter(n=>group(n)>=3&&!slots.includes(n)))
 return '<div class="kitchen"><div class="back">'+rail('toast','Тостер',inGroup(0))+rail('sauce','Соусы',inGroup(2))+rail('veg','Начинки',veg)+'</div><div class="worktop">'+board(r,list,false)+'</div>'+rail('grill','Гриль и фри',inGroup(1))+'</div>'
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
  const heading=list[i-1]?.side!==item.side?'<h3>'+(!r.assembly.top&&item.side==='bottom'?'Сборка':sideName[item.side])+'</h3>':''
  return heading+'<div class="portion"><span>'+ (i-list.findIndex(x=>x.side===item.side)+1) +'</span><b>'+esc(item.ingredient)+'</b><em>'+esc(item.quantity||'')+'</em></div>'
 }).join('')
 return '<aside class="guide"><button data-act="hint" aria-expanded="'+!s.hideHints+'">'+(s.hideHints?'Показать рецепт ＋':'Рецептура <small>Свернуть −</small>')+'</button>'+
 (s.hideHints?'':'<div class="paper">'+rows+(r.category==='pita'?'<p>Сложи тортилью конвертом.</p>':'')+'</div>')+'</aside>'
}
function draw(){
 const scroll=document.querySelector('.paper')?.scrollTop||0

 const root=$('game'),r=recipe()
 document.body.classList.toggle('playing',s.phase==='play')

 $('record').textContent='★ '+s.best
 if(!r||!s.phase){
 root.innerHTML=`<article class="welcome"><div class="lights" aria-hidden="true"></div><small>BK8 • НОВАЯ СМЕНА</small><h1>Бургер<br>мастер</h1><div class="hero"><div class="stack">${['Булочка','Котлета','Сыр Чеддер','Салат','Томат','Булочка'].map(layer).join('')}</div></div></article>
 <div class="options">
 ${[['learn','Обучение','С рецептом · без таймера'],['test','Испытание','90 секунд · на рекорд']].map(([k,a,b])=>`<button data-mode="${k}" class="choice ${mode===k?'active':''}"><b>${a}</b><span>${b}</span></button>`).join('')}
 </div><label class="dose">Серый соус на схеме<select id="dose"><option value="press">2 нажатия</option><option value="turn" ${s.turns?'selected':''}>3 оборота</option></select></label>${mode==='learn'?'<select id="dish" aria-label="Выбери блюдо">'+recipes.map((r,i)=>'<option value="'+i+'" '+(i===s.lesson%recipes.length?'selected':'')+'>'+esc(r.name)+'</option>').join('')+'</select>':''}<button class="main" data-act="start">▶ Играть</button>${leaders()}`
 return
 }
 const list=portions(r),done=s.phase==='done'
 const head=monitor(r)
 if(s.phase!=='play'){
 root.innerHTML=head+`<article><h2>${done?'Заказ готов! Отличная работа!':'Время вышло'}</h2>${done?board(r,steps(r),true):''}
 ${mode==='test'?'<h2>'+(done?'+'+s.gain+' · ':'')+'Всего: '+s.points+'</h2><p>'+(done&&s.newBest?'Новый личный рекорд: ':'Рекорд: ')+s.best+'</p>'+publish():''}</article>
 <button class="main" data-act="${done?'next':'start'}">${done?'Следующий заказ':'Новая серия'} →</button>
 ${mode==='learn'?'<h2>Рецепт</h2><ol>'+steps(r).map(i=>'<li>'+sideName[i.side]+' · '+esc(i.ingredient)+' '+esc(i.quantity||'')+'</li>').join('')+'</ol>':''}`
 return
 }
 root.innerHTML=head+`<div class="line"><progress value="${s.index}" max="${list.length}"></progress><b>${s.index}/${list.length}</b></div>
 <div id="feedback" aria-live="polite">${s.index?'Выбрано: '+(r.assembly.top?sideName[side]:'Основа'):'1 нажатие = 1 единица · граммы целой порцией'}</div>
 <div class="station ${mode==='learn'&&!s.hideHints?'open':''}">
 ${mode==='learn'?ticket(r,steps(r)):''}
 ${counter(r,s.built)}</div>
 <div class="dispatch"><button data-act="undo" ${s.index?'':'disabled'}>↶ Убрать последнее</button><button data-act="serve" ${s.index===list.length?'':'disabled'}>Отдать заказ →</button></div>`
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
 if(d.act==='publish'){
  window.parent.openBotDeepLink('bm_'+s.bestSeries+'_'+s.bestPerfect)
  return
 }
 if(d.act==='hint'&&mode==='learn'){s.hideHints=!s.hideHints;save();return draw()}
 if(d.item!=null){
  if(locked.item===d.item&&Date.now()<locked.until)return
  locked={item:d.item,until:60+Date.now()};pick(names[d.item]);return
 }
 if(d.act==='serve')return handoff()
 if(d.act==='undo')return undo()
 if(d.act==='start'&&$('dose'))s.turns=$('dose').value==='turn'
 if(d.act==='start'&&$('dish'))s.lesson=Number($('dish').value)
 if(d.act==='start'||d.act==='next')return start(d.act==='next')
 if(d.act==='exit'){s.phase=null;save()}
 if(d.mode)mode=d.mode
 if(d.side){side=s.side=d.side;save()}
 draw()
}

window.addEventListener('storage',e=>{if(e.key===key())load();else if(!s.phase&&e.key?.startsWith("bk8-shift3:"))draw()})
setInterval(tick,250)
load()
