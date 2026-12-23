const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('docs/language.js','utf8');
const context={};
vm.runInNewContext(src.slice(0,src.indexOf('  const skip='))+'globalThis.set=x=>lang=x;globalThis.update=update;})();',context);
const node={data:'📅 Расписание'};
for(const [code,label] of [['en','Schedule'],['tg','Ҷадвали кор'],['ru','Расписание']]){
  context.set(code);context.update(node,'text');context.update(node,'text');
  assert.equal(node.data,'📅 '+label);
}
context.set('tg');
node.data='Выходной';context.update(node,'text');assert.equal(node.data,'Рӯзи истироҳат');
node.data='08:00–16:00';context.update(node,'text');assert.equal(node.data,'08:00–16:00');
