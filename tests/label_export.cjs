const fs = require("node:fs"), vm = require("node:vm"), assert = require("node:assert/strict");
const lines = [];
const canvas = {getContext: () => ({
  fillRect() {},
  measureText(value) { return {width: value.length * parseInt(this.font.split(" ")[1]) * 0.6}; },
  fillText(value) { lines.push(value); }
})};
const ctx = {document: {createElement: () => canvas}};
vm.runInNewContext(fs.readFileSync("docs/storage-calculator.js","utf8").replace("storageBuildCalculator();",""),ctx);
const start = new Date(2026,0,31,23,30);
const end = ctx.storageAddHours(start,1.5);
assert.equal(end.getDate(),1);
ctx.storageLabelImage("Сыр",start,end,30,20);
assert.deepEqual([canvas.width,canvas.height],[240,160]);
assert.deepEqual(lines,["Сыр","Начало: "+ctx.storageFormatDate(start),"До: "+ctx.storageFormatDate(end)]);
assert.throws(()=>ctx.storageLabelImage("Я".repeat(200),start,end,15,10),/не помещается/);
