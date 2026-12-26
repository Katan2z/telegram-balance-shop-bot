const assert = require('node:assert/strict');
const {test} = require('node:test');
const {encodeRasterJob} = require('../docs/print/rp215.js');

test('encodes a 30x20 mm raster label and selected copy count', () => {
  const pixels = new Uint8ClampedArray(240 * 160 * 4).fill(255);
  pixels[0] = 0;
  pixels[(239 * 4)] = 0;
  const canvas = {
    width: 240,
    height: 160,
    getContext: () => ({getImageData: () => ({data: pixels})})
  };
  const job = encodeRasterJob(canvas, 4);
  const prefix = Buffer.from('SIZE 30 mm,20 mm\\r\\nCLS\\r\\nBITMAP 0,0,30,160,0,');
  assert.ok(job instanceof Uint8Array);
  assert.equal(Buffer.from(job.slice(0,prefix.length)).toString(),prefix.toString());
  assert.equal(job[prefix.length],127);
  assert.equal(job[prefix.length + 29],254);
  assert.equal(Buffer.from(job.slice(-12)).toString(),'\\r\\nPRINT 1,4\\r\\n');
  assert.equal(job.length,prefix.length + 4800 + 12);
});

test('rejects unsupported sizes and copy counts', () => {
  const canvas = {width:240,height:160,getContext:()=>({getImageData:()=>({data:new Uint8ClampedArray(240*160*4)})})};
  assert.throws(()=>encodeRasterJob({...canvas,width:320},1),/30/);
  assert.throws(()=>encodeRasterJob(canvas,0),/30/);
  assert.throws(()=>encodeRasterJob(canvas,101),/30/);
});
