const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ctx = {URL, Date, btoa, atob, TextEncoder, TextDecoder, window:{STORAGE_ITEMS:[]},document:{getElementById:()=>null,querySelector:()=>null}};
for (const name of ['quick-config','storage-times','storage-label','storage-calculator','storage-quick']) {
  vm.runInNewContext(fs.readFileSync('docs/'+name+'.js','utf8'),ctx);
}
const tiles=JSON.parse(fs.readFileSync('docs/migrations/20261229_quick_tiles.sql','utf8').split('$seed$')[1]);
ctx.configureQuick(tiles);
const items = ctx.window.STORAGE_ITEMS;
const now = new Date(2026,11,31,23,59,59,999);
const pair = (key,rows=items,which='both',date=now) => ctx.storageQuickJobs(rows,'closing',key,'',date,which);
const close = (key,condition,rows=items) => ctx.storageQuickJobs(rows,'closing',key,condition,now,'2')[0];
const thaw = (key,rows=items) => ctx.storageQuickJobs(rows,'defrost',key,'',now)[0];
const times = job => Array.from(job.rows,row=>row.value);
const catalog = name => items.find(i=>i.name===name);
const link = (job,count=1) => new URL(ctx.BK8Label.url('https://example.test/shop/',Array.isArray(job)?job:[job],count));

test('local dates are calendar dates before/after 20:00, month end, leap day and New Year',()=>{
  for (const [year,month,day] of [[2026,11,31],[2026,0,31],[2028,1,28],[2028,1,29],[2026,2,29],[2026,9,25]]) {
    for(const hour of [0,8,19,20,23]) {
      const current = new Date(year,month,day,hour,32,14,55);
      assert.equal(+ctx.quickStart(tiles[0].products[0].timers[0],current),+new Date(year,month,day,20));
      assert.equal(+ctx.quickStart(tiles[1].products[0].timers[0],current),+new Date(year,month,day+1,8));
      assert.equal(current.getMinutes(),32);
    }
  }
});
test('defrost includes storage, never adds it twice',()=>{
  assert.deepEqual(times(thaw('tortilla')),['20:00, 31.12','08:00, 01.01','20:00, 04.01']);
  assert.deepEqual(times(thaw('crispy-defrost')),['20:00, 31.12','21:30, 31.12','20:00, 03.01']);
  assert.deepEqual(times(thaw('buns')),['20:00, 31.12','02:00, 01.01','02:00, 03.01']);
  assert.equal(thaw('buns').rows[2].date.getFullYear(),2027);
});
test('two jalapeño conditions never share the wrong shelf life or add an extra hour',()=>{
  const legacy=catalog('Халапеньо (Oliveto)');
  const imported={name:'Халапеньо',productionVariants:Array.from(ctx.storageProductionVariants(legacy)).reverse()};
  for (const rows of [[legacy],[legacy,imported]]) {
    const brine=close('jalapeno-brine','',rows);
    assert.deepEqual(times(brine),['08:00, 01.01','09:00, 01.01','20:00, 01.01']);
    assert.equal(brine.rows[1].label,'Использовать с');
    assert.equal(brine.mode.hours,12);
    assert.equal(brine.mode.readyHours,1);
    assert.equal(brine.mode.temperingHours,1);
    assert.throws(()=>close('jalapeno-dry','',rows),/выдержку/);
    assert.deepEqual(times(close('jalapeno-dry','fresh',rows)),['08:00, 01.01','09:00, 01.01','10:00, 01.01']);
    assert.deepEqual(times(close('jalapeno-dry','held',rows)),['08:00, 01.01','10:00, 01.01']);
  }
});
const currentOnion = {...catalog('Лук нарезанный'),name:'Лук нарезанный полукольцами',prepHours:16,prepRaw:'ТД = 16 часов'};
const currentItems = [...items,currentOnion];
test('live zero hold preset still follows drained jalapeño catalog condition',()=>{
  const live=structuredClone(tiles);
  const timer=live.find(t=>t.id==='closing').products.find(p=>p.key==='jalapeno-dry').timers[0];
  timer.hold=0;
  ctx.configureQuick(live);
  try {
    assert.deepEqual(times(close('jalapeno-dry','fresh')),['08:00, 01.01','09:00, 01.01','10:00, 01.01']);
    assert.deepEqual(times(close('jalapeno-dry','held')),['08:00, 01.01','10:00, 01.01']);
    timer.hours=3;
    assert.throws(()=>close('jalapeno-dry','fresh'),/не совпадает/);
  } finally {ctx.configureQuick(tiles);}
});
test('month offsets and marking places belong to their own stages',()=>{
  assert.equal(ctx.storageParseHours('6 месяцев + 1 час'),4321);
  assert.equal(ctx.storageParseHours('1 мес. 15 дней'),1080);
  const frozen=ctx.storageModesForItem({...catalog('Булочки в ассортименте'),prepPlace:''});
  assert.equal(frozen.find(m=>m.id==='defrost').place,'—');
  const moved=ctx.storageModesForItem({prepHours:12,prepPlace:'Холодильник',storageRaw:'',productionLabel:'ТД = 2 часа',productionPlace:'Пэн'});
  assert.equal(moved.find(m=>m.id==='moved').place,'—');
  assert.equal(moved.find(m=>m.id==='production').place,'Пэн');
});
const expectedPairs = {
  tomato:[['09:00, 01.01','21:00, 01.01'],['10:00, 01.01','13:00, 01.01']],
  salad:[['08:00, 01.01','20:00, 01.01'],['08:00, 01.01','09:00, 01.01','11:00, 01.01']],
  onion:[['08:00, 01.01','00:00, 02.01'],['08:00, 01.01','09:00, 01.01','11:00, 01.01']],
  crispy:[['10:00, 01.01','18:00, 01.01']],
  cheddar:[['10:00, 01.01','22:00, 01.01'],['10:00, 01.01','12:00, 01.01']],
  hohland:[['10:00, 01.01','22:00, 01.01'],['10:00, 01.01','12:00, 01.01']],
  parmesan:[['10:00, 01.01','22:00, 01.01'],['10:00, 01.01','14:00, 01.01']],
  cucumber:[['09:00, 01.01','09:00, 02.01'],['09:00, 01.01','09:00, 02.01']]
};
test('closing presets use next-day starts, separate preparation and production, and calendar rollover',()=>{
  for (const [key,expected] of Object.entries(expectedPairs)) {
    const jobs=pair(key,currentItems);
    assert.deepEqual(Array.from(jobs,times),expected,key);
    assert.ok(jobs.every(j=>!j.product.includes('№')));
    jobs.forEach((job,i)=>{
      const selected=pair(key,currentItems,String(i+1));
      assert.equal(selected.length,1);
      assert.equal(selected[0].product,job.product);
      assert.deepEqual(times(selected[0]),expected[i]);
      assert.equal(selected[0].start.getFullYear(),2027);
    });
  }
  assert.deepEqual(times(pair('onion',currentItems,'1',new Date(2026,11,30))[0]),['08:00, 31.12','00:00, 01.01']);
  assert.deepEqual(times(pair('cucumber',items,'2',new Date(2028,1,28))[0]),['09:00, 29.02','09:00, 01.03']);
  const cheese={name:'Сыр ломтики Хохланд/Чеддер',prepHours:12,prepRaw:'ТД = 12 часов',productionVariants:[{label:'ТД = 2 часа',hours:2}]};
  assert.deepEqual(Array.from(pair('cheddar',[cheese]),times),expectedPairs.cheddar);
  assert.throws(()=>pair('onion'),/не совпадает/); // old embedded 18h is not the 16h preset
  assert.deepEqual(times(close('onion')),expectedPairs.onion[1]);
  assert.throws(()=>pair('tomato',[catalog('Помидоры нарезанные')]),/Нет продукта/);
  assert.throws(()=>pair('cucumber',[{...catalog('Огурцы маринованные'),prepRaw:'ТД = 24 часа (без рассола)'}]),/первого таймера/);
});

test('missing, ambiguous and inconsistent conditions do not produce a quick label',()=>{
  const buns=catalog('Булочки в ассортименте');
  assert.throws(()=>thaw('buns',[]),/Нет продукта/);
  assert.throws(()=>thaw('buns',[buns,buns]),/несколько/);
  assert.throws(()=>thaw('buns',[{...buns,storageHours:null}]),/хранение/);
  assert.throws(()=>thaw('buns',[{...buns,prepHours:40}]),/хранение/);
  assert.throws(()=>thaw('buns',[{...buns,storageRaw:'24 часа'}]),/хранение/);
  assert.throws(()=>close('cucumber','',[{name:'Огурцы маринованные',productionLabel:'ТД = 24 часа (с рассолом)'}]),/условия/);
  assert.throws(()=>close('onion','',[{name:'Лук нарезанный',productionLabel:'ТД = 3 часа (включая выдержку)'}]),/выдержки/);
  assert.throws(()=>close('jalapeno-brine','',[{name:'Халапеньо',productionLabel:'ТД = 3 часа (с рассолом, выдержка 1 час)'}]),/12 часов/);
  assert.throws(()=>close('parmesan','',[{name:'Сыр Пармезан',productionVariants:[]}]),/условия/);
  assert.throws(()=>close('parmesan','',[{name:'Сыр Пармезан',productionVariants:[
    {label:'ТД = 4 часа',hours:4},{label:'ТД = ?',hours:null}
  ]}]),/условия/);
  assert.throws(()=>link(close('salad'),101),/100/);
  assert.throws(()=>link(close('salad'),0),/100/);
  assert.throws(()=>link(close('salad'),1.5),/100/);
});

// Run the real print page script with a recording canvas. This same canvas is encoded for the RP215.
function printPage(url) {
  const elements={},lines=[],sent=[];
  function element(id) {
    return elements[id] ||= {value:'',textContent:'',dataset:{},classList:{toggle(){}},
      setAttribute(){},appendChild(){},addEventListener(type,fn){this[type]=fn;},
      querySelector:selector=>element(id+selector)};
  }
  element('secondCanvas').getContext=element('labelPreview').getContext=()=>({
    fillRect(){},measureText(text){return {width:text.length*Number(this.font.match(/\d+/)[0])*0.52};},
    fillText:(line,x,y)=>{assert.ok(x>=0 && y<160);lines.push(line);}
  });
  const BK8Print={
    createSession:()=>({connect:async selected=>selected('RP215'),printOne:async data=>sent.push([...data])}),
    encodeRasterJob:(canvas,count)=>[canvas===element('labelPreview')?1:2,count]
  };
  const page={document:{getElementById:element,createElement:()=>element('secondCanvas')},window:{isSecureContext:true,BK8Print,addEventListener(){}},BK8Print,
    navigator:{bluetooth:{requestDevice(){}}},URLSearchParams,location:url,Date,BK8Label:ctx.BK8Label};
  vm.runInNewContext(fs.readFileSync('docs/print/print.js','utf8'),page);
  return {elements,lines,sent};
}
test('paired timers draw both layouts, print once with identical copy counts, never accept a partial set',async()=>{
  for (const [key,expected] of Object.entries(expectedPairs)) {
    if (expected.length !== 2) continue;
    const jobs=pair(key,currentItems);
    const url=link(jobs,3);
    const {elements,lines,sent}=printPage(url);
    jobs.forEach((job,i)=>{
      const info=i?'secondInfo':'labelInfo';
      assert.equal(elements[info+'strong'].textContent,job.product);
      const labels=Array.from(job.rows,row=>row.label+': '+row.value);
      assert.equal(elements[info+'span'].textContent,labels.join('\n'));
      for (const label of labels) assert.ok(lines.includes(label));
    });
    await elements.connect.click();
    assert.match(elements.print.textContent,/6 шт/);
    await Promise.all([elements.print.click(),elements.print.click()]);
    assert.deepEqual(sent,[[1,3,2,3]]);
    const malformed=JSON.parse(url.searchParams.get('pair'));
    malformed[1].hours=-1;
    url.searchParams.set('pair',JSON.stringify(malformed));
    assert.equal(printPage(url).elements.connect.disabled,true);
    url.searchParams.set('pair',JSON.stringify(malformed.slice(0,1)));
    assert.equal(printPage(url).elements.connect.disabled,true);
  }
});
test('preview, URL, print info and raster share all dates, including ordinary defrost',()=>{
  const tortilla = catalog('Тортилья 9"');
  const mode=ctx.storageModesForItem(tortilla).find(m=>m.id==='defrost');
  const start=new Date(2026,0,31,20);
  const ordinary={mode,product:tortilla.name,start,rows:ctx.BK8Label.stages(start,mode)};
  for(const row of ordinary.rows) assert.ok(ctx.storageModeCard(tortilla,mode,start).includes(row.value));
  for (const job of [ordinary,thaw('buns'),thaw('crispy-defrost'),close('salad'),close('jalapeno-brine'),close('onion'),close('cucumber')]) {
    const url=link(job,5);
    assert.equal(url.pathname,'/shop/print/index.html');
    assert.equal(url.searchParams.get('count'),'5');
    assert.equal(url.searchParams.get('start'),job.start.toISOString());
    const {elements,lines}=printPage(url);
    const expected=Array.from(job.rows,r=>r.label+': '+r.value);
    assert.deepEqual(lines.slice(-expected.length),expected);
    assert.equal(elements.labelInfospan.textContent,expected.join('\n'));
    assert.equal(elements.connect.hidden,false);
  }
  const bad=link(close('salad'));
  bad.searchParams.set('temperingHours','4');
  assert.equal(printPage(bad).elements.connect.disabled,true);
  bad.searchParams.set('temperingHours','1');
  bad.searchParams.set('product','Я'.repeat(1000));
  assert.equal(printPage(bad).elements.connect.disabled,true);
});
test('one complete set, no timer numbers, no duplicate cheese, no partial send',async()=>{
  const all=(group,state)=>ctx.storageQuickJobs(currentItems,group,'all',state,now);
  assert.throws(()=>all('closing',''),/выдержку/);
  for (const [group,size] of [['defrost',3],['closing',15]]) {
    const jobs=all(group,'fresh');
    assert.equal(jobs.length,size);
    assert.ok(jobs.every(job=>!job.product.includes('№')));
    const url=link(jobs);
    const parsed=ctx.BK8Label.read(url.searchParams);
    assert.deepEqual(Array.from(parsed,times),Array.from(jobs,times));
    const {elements,sent}=printPage(url);
    await elements.connect.click();
    await elements.print.click();
    assert.equal(sent.length,1);
    assert.equal(sent[0].length,size*2);
    url.searchParams.set('size',size-1);
    assert.equal(printPage(url).elements.connect.disabled,true);
  }
});
test('sauce tube presets use next-day 09:00 labels and correct names',()=>{
  const cases=[
    ['sauce','Соус',24,0],
    ['sauce-temper','Соус',24,1],
    ['parmesan-tube','Пармезан',12,0],
    ['parmesan-temper','Пармезан',12,1]
  ];
  for (const [key,name,hours,hold] of cases) {
    const [job]=ctx.storageQuickJobs(currentItems,'tube',key,'',now);
    assert.equal(job.product,name);
    assert.equal(job.start.getDate(),new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getDate());
    assert.equal(job.start.getHours(),9);
    const expected = key === 'sauce-temper' ? ['09:00, 01.01','10:00, 01.01','09:00, 02.01'] : key === 'parmesan-temper' ? ['09:00, 01.01','10:00, 01.01','21:00, 01.01'] : hours===24 ? ['09:00, 01.01','09:00, 02.01'] : ['09:00, 01.01','21:00, 01.01'];
    assert.deepEqual(times(job),expected);
    assert.equal(job.mode.hours,hours);
    assert.equal(job.mode.temperingHours||0,hold);
  }
});
test('both launchers open the same job, blocking unavailable catalog',()=>{
  const job=close('jalapeno-brine');
  const open=()=>ctx.storageOpenPrint([job],3);
  const urls=[];
  ctx.window.location={href:'https://example.test/shop/'};
  ctx.window.open=(url,target,features)=>{assert.equal(target,'_blank');assert.equal(features,'noopener');urls.push(url);};
  open();
  ctx.window.Telegram={WebApp:{openLink:url=>urls.push(url)}};
  open();
  ctx.window.STORAGE_CATALOG_BLOCKED=true;
  assert.throws(open,/каталога/);
  assert.deepEqual(urls,[link(job,3).href,link(job,3).href]);
});
test('dip uses actual print instant for each of eight names',()=>{
 const jobs=ctx.storageQuickJobs(items,'dip','all','',now)
 const at=new Date(2027,0,1,1,12)
 const rows=ctx.BK8Label.read(link(jobs).searchParams,at)
 assert.equal(rows.length,8)
 rows.forEach((row,i)=>{
  assert.equal(row.product,tiles[3].products[i].label)
  assert.equal(+row.rows[0].date,+at)
  assert.equal(+row.rows.at(-1).date,+at+120*3600000)
 })
})
test('refresh filters inactive rows and fails closed on errors',async()=>{
 const panel={},manual={}
 ctx.document.getElementById=id=>id==='storageQuickPrint'?panel:manual
 ctx.window.APP_CONFIG={SUPABASE_URL:'https://test',SUPABASE_ANON_KEY:'test'}
 ctx.AbortSignal=AbortSignal
 const rows=structuredClone(tiles)
 rows[0].active=false
 rows[3].products[0].active=false
 ctx.fetch=async()=>({ok:true,json:async()=>rows})
 ctx.storageBuildQuickPrint=()=>{}
 await ctx.refreshQuick()
 assert.equal(ctx.storageQuickJobs(items,'dip','all','',now).length,7)
 assert.throws(()=>ctx.storageQuickJobs(items,'defrost','all','',now))
 ctx.fetch=async()=>({ok:false})
 await ctx.refreshQuick()
 assert.match(panel.textContent,/отключена/)
 assert.equal(manual.hidden,false)
 const t={...tiles[3].products[0].timers[0],start:'offset',offset:90}
 assert.equal(+ctx.quickStart(t,now),+now+5400000)
 assert.throws(()=>ctx.quickStart({...t,hours:0},now))
 assert.throws(()=>ctx.quickStart({...t,start:'fixed',time:'25:00'},now))
})
