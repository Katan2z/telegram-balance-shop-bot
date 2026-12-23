const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('docs/language.js','utf8');
let saved='tg';
const context={localStorage:{getItem:()=>saved,setItem:(_,code)=>{saved=code;}}};
vm.runInNewContext(src.slice(0,src.indexOf('  const skip='))+'globalThis.set=x=>lang=x;globalThis.update=update;})();',context);
const node={data:'📅 Расписание'};
assert.equal(saved,'tk');
context.update(node,'text');
assert.equal(node.data,'📅 Iş tertibi');
for(const [code,label] of [['en','Schedule'],['tk','Iş tertibi'],['ru','Расписание']]){
  context.set(code);context.update(node,'text');context.update(node,'text');
  assert.equal(node.data,'📅 '+label);
}
context.set('tk');
node.data='Выходной';context.update(node,'text');assert.equal(node.data,'Dynç güni');
node.data='08:00–16:00';context.update(node,'text');assert.equal(node.data,'08:00–16:00');
