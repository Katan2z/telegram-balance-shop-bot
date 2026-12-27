const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ctx = {URL, Date, window:{STORAGE_ITEMS:[]},document:{getElementById:()=>null,querySelector:()=>null}};
for (const name of ['storage-times','storage-label','storage-calculator','storage-quick']) {
  vm.runInNewContext(fs.readFileSync('docs/'+name+'.js','utf8'),ctx);
}
const items = ctx.window.STORAGE_ITEMS;
const now = new Date(2026,11,31,23,59,59,999);
const close = (key,condition,rows=items) => ctx.storageQuickJob(rows,'closing',key,condition,now);
const thaw = (key,rows=items) => ctx.storageQuickJob(rows,'defrost',key,'',now);
const times = job => Array.from(job.rows,row=>row.value);
const catalog = name => items.find(i=>i.name===name);
const link = (job,count=1) => new URL(ctx.BK8Label.url('https://example.test/shop/',job.product,job.start,job.mode,count));

test('local dates are calendar dates before/after 20:00, month end, leap day and New Year',()=>{
  for (const [year,month,day] of [[2026,11,31],[2026,0,31],[2028,1,28],[2028,1,29],[2026,2,29],[2026,9,25]]) {
    for(const hour of [0,8,19,20,23]) {
      const current = new Date(year,month,day,hour,32,14,55);
      assert.equal(+ctx.storageQuickPrintDate('defrost',current),+new Date(year,month,day,20));
      assert.equal(+ctx.storageQuickPrintDate('closing',current),+new Date(year,month,day+1,8));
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
    assert.deepEqual(times(brine),['08:00, 01.01','09:00, 01.01','09:00, 01.01','20:00, 01.01']);
    assert.equal(brine.mode.hours,12);
    assert.equal(brine.mode.readyHours,1);
    assert.equal(brine.mode.temperingHours,1);
    assert.throws(()=>close('jalapeno-dry','',rows),/выдержку/);
    assert.deepEqual(times(close('jalapeno-dry','fresh',rows)),['08:00, 01.01','09:00, 01.01','09:00, 01.01','10:00, 01.01']);
    assert.deepEqual(times(close('jalapeno-dry','held',rows)),['08:00, 01.01','10:00, 01.01']);
  }
});
test('production conditions use catalog durations for each product',()=>{
  assert.deepEqual(times(close('salad')),['08:00, 01.01','09:00, 01.01','10:00, 01.01','11:00, 01.01']);
  assert.deepEqual(times(close('onion')),['08:00, 01.01','09:00, 01.01','11:00, 01.01']);
  for (const [key,end] of Object.entries({cucumber:'08:00, 02.01',tomato:'11:00, 01.01',cheddar:'10:00, 01.01',
    hohland:'10:00, 01.01',parmesan:'12:00, 01.01',crispy:'16:00, 01.01'})) {
    assert.deepEqual(times(close(key)),['08:00, 01.01',end]);
  }
  const combined={name:'Сыр ломтики Хохланд/Чеддер',productionVariants:[{label:'ТД = 90 минут',hours:1.5}]};
  assert.deepEqual(times(close('cheddar','',[combined])),['08:00, 01.01','09:30, 01.01']);
  const changed={name:'Салат Айсберг',productionVariants:[{hours:3,label:'ТД = 3 часа (включая 1 час время выдержки)'}]};
  assert.deepEqual(times(close('salad','',[changed])),times(close('salad')));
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
  const elements={},lines=[];
  function element(id) {
    return elements[id] ||= {value:'',textContent:'',dataset:{},classList:{toggle(){}},addEventListener(){},
      querySelector:selector=>element(id+selector)};
  }
  element('labelPreview').getContext=()=>({
    fillRect(){},measureText(text){return {width:text.length*Number(this.font.match(/\d+/)[0])*0.52};},
    fillText:(line,x,y)=>{assert.ok(x>=0 && y<160);lines.push(line);}
  });
  const page={document:{getElementById:element},window:{isSecureContext:true,BK8Print:{},addEventListener(){}},
    navigator:{bluetooth:{requestDevice(){}}},URLSearchParams,location:url,Date,BK8Label:ctx.BK8Label};
  vm.runInNewContext(fs.readFileSync('docs/print/print.js','utf8'),page);
  return {elements,lines};
}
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
  bad.searchParams.set('readyHours','4');
  assert.equal(printPage(bad).elements.connect.disabled,true);
  bad.searchParams.set('readyHours','2');
  bad.searchParams.set('product','Я'.repeat(1000));
  assert.equal(printPage(bad).elements.connect.disabled,true);
});
test('both launchers open the same job, blocking unavailable catalog',()=>{
  const job=close('jalapeno-brine');
  const open=()=>ctx.storageOpenPrint(job.product,job.start,job.mode,3);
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
