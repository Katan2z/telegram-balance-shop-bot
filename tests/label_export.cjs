const fs = require("node:fs"), vm = require("node:vm"), assert = require("node:assert/strict");
const lines = [];
const canvas = {getContext: () => ({
  fillRect() {},
  measureText(value) { return {width: value.length * parseInt(this.font.split(" ")[1]) * 0.6}; },
  fillText(value) { lines.push(value); }
})};
const ctx = {document: {createElement: () => canvas}};
vm.runInNewContext(fs.readFileSync("docs/storage-label.js","utf8"),ctx);
vm.runInNewContext(fs.readFileSync("docs/storage-calculator.js","utf8").replace("storageBuildCalculator();",""),ctx);
const start = new Date(2026,0,31,23,30);
const end = ctx.storageAddHours(start,1.5);
assert.equal(end.getDate(),1);
ctx.storageLabelImage("Сыр",start,end,30,20);
assert.deepEqual([canvas.width,canvas.height],[240,160]);
assert.deepEqual(lines,["Сыр","Начало: "+ctx.storageFormatDate(start),"До: "+ctx.storageFormatDate(end)]);
assert.throws(()=>ctx.storageLabelImage("Я".repeat(200),start,end,15,10),/не помещается/);
ctx.btoa = btoa;
const data = new Uint8Array(240*160*4).fill(255);
data[0] = data[239*4] = 0;
const label = {width:240,height:160,getContext:()=>({getImageData:()=>({data})})};
const job = Buffer.from(ctx.storageRp215Job(label,3).split(",")[1],"base64");
const prefix = "SIZE 30 mm,20 mm\r\nCLS\r\nBITMAP 0,0,30,160,0,";
assert.equal(job.subarray(0,prefix.length).toString(),prefix);
assert.equal(job[prefix.length],127);
assert.equal(job[prefix.length+29],254);
assert.equal(job.subarray(prefix.length+4800).toString(),"\r\nPRINT 1,3\r\n");
assert.throws(()=>ctx.storageRp215Job(label,101));
