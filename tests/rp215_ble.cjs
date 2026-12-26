const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createSession} = require('../docs/print/rp215.js');

const service = '0000ff00-0000-1000-8000-00805f9b34fb';
const channel = '0000ff02-0000-1000-8000-00805f9b34fb';

function printer({uuid=channel, response=true, failAt=0, maxChunk=180}={}) {
  const packets=[], logs=[];
  const device = new EventTarget();
  device.name='RP215-Test';
  const write = async bytes => {
    if (bytes.length > maxChunk) throw new DOMException('Packet too large','InvalidModificationError');
    packets.push(Buffer.from(bytes));
    if (packets.length === failAt) throw new DOMException('Lost','NetworkError');
  };
  const writer = {
    uuid, properties:{write:response,writeWithoutResponse:true},
    writeValueWithResponse:response ? write : assert.fail,
    writeValueWithoutResponse:write
  };
  const other = {uuid:'unrelated',properties:{write:true},writeValueWithResponse:assert.fail};
  const server = device.gatt = {
    connected:false,
    async connect(){ this.connected=true; return this; },
    disconnect(){ this.connected=false; device.dispatchEvent(new Event('gattserverdisconnected')); },
    async getPrimaryServices(){
      return [{uuid:service,async getCharacteristics(){return [other,writer];}}];
    }
  };
  const bluetooth={
    async requestDevice(options){
      assert.ok(options.optionalServices.includes(service));
      return device;
    }
  };
  let disconnected=0;
  const session=createSession(bluetooth,line=>logs.push(line),()=>{disconnected++;});
  return {session,packets,server,logs,disconnects:()=>disconnected};
}

for (const response of [true,false]) {
  test('one explicit TSPL label, response='+response,async()=>{
    const {session,packets,server,logs,disconnects}=printer({response});
    await session.connect(name=>assert.equal(name,'RP215-Test'));
    assert.equal(packets.length,0);
    const printing=session.printOne();
    await assert.rejects(session.printOne(),{name:'InvalidStateError'});
    await printing;
    await assert.rejects(session.printOne(),{name:'InvalidStateError'});
    assert.ok(packets.every(chunk=>chunk.length<=180 && chunk.length>0));
    assert.ok(packets.length < 35, 'fast BLE mode should use substantially fewer packets');
    const job=Buffer.concat(packets).toString('ascii');
    assert.match(job,/^SIZE 30 mm,20 mm\r\nCLS\r\n/);
    assert.ok(job.includes('"BK8 PRINT"'));
    assert.ok(job.endsWith('\r\nPRINT 1,1\r\n'));
    assert.equal(job.split('\r\n').filter(cmd=>cmd.startsWith('PRINT')).length,1);
    assert.ok(!logs.join('').includes('RP215-Test'));
    session.close();
    assert.equal(server.connected,false);
    assert.equal(disconnects(),0);
  });
}
test('unknown writer never receives data',async()=>{
  const {session,server,packets}=printer({uuid:'unknown'});
  await assert.rejects(session.connect(()=>{}),{name:'NotSupportedError'});
  assert.equal(server.connected,false);
  assert.equal(packets.length,0);
});
test('failed packet is not retried',async()=>{
  const {session,packets,server}=printer({failAt:2});
  await session.connect(()=>{});
  await assert.rejects(session.printOne(),{name:'NetworkError'});
  assert.equal(server.connected,false);
  await assert.rejects(session.printOne());
  assert.equal(packets.length,2);
});
test('disconnection stops further writes',async()=>{
  const {session,packets,server,disconnects}=printer();
  await session.connect(()=>{});
  const sending=session.printOne();
  server.disconnect();
  await assert.rejects(sending);
  assert.equal(disconnects(),1);
  assert.equal(packets.length,1);
});
test('closing a pending connection releases it even if it completes later',async()=>{
  const {session,server,packets}=printer();
  let resolve;
  server.connect=()=>new Promise(done=>{resolve=done;});
  const pending=session.connect(()=>{});
  await Promise.resolve();
  session.close();
  server.connected=true;
  resolve(server);
  await assert.rejects(pending);
  assert.equal(server.connected,false);
  assert.equal(packets.length,0);
});

test('falls back to 20-byte packets when printer rejects larger BLE writes',async()=>{
  const {session,packets}=printer({maxChunk:20});
  await session.connect(()=>{});
  await session.printOne();
  assert.ok(packets.every(chunk=>chunk.length<=20 && chunk.length>0));
  const job=Buffer.concat(packets).toString('ascii');
  assert.ok(job.startsWith('SIZE 30 mm,20 mm\\r\\nCLS\\r\\n'));
  assert.ok(job.endsWith('\\r\\nPRINT 1,1\\r\\n'));
});
