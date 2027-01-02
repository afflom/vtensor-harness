import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {placement} from '../../prism/obligations/volume.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import authority from '../../prism/shard-grant/equivalence.json' with {type:'json'};
import reference from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import stream from '../../prism/linear-use/stream.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const nonnegative=v=>Number.isSafeInteger(v)&&v>=0;

export function verifyEvidence({pin,lifecycle,chat,withdraw,damage,mounts}){
  assert.equal(pin.root,model.root);
  assert.equal(pin.volume.root,pin.root);
  assert.equal(pin.relation,placement().key);
  for(const sha of [pin.catalog,pin.volume.layout])assert.match(sha,/^[0-9a-f]{64}$/);
  const size=model.shards.reduce((sum,s)=>sum+s.bytes,0);
  assert.equal(pin.volume.bytes+pin.headerBytes,size);
  assert(pin.volume.start+pin.volume.bytes<=pin.volume.size);
  assert.equal(pin.runs.length,model.shards.length);
  assert(pin.runs.every(n=>nonnegative(n)&&n>0));
  for(const m of Object.values(mounts)){
    assert(m.mountMs>0&&Number.isFinite(m.mountMs));
    assert.equal(m.imageBytes,pin.volume.size);
    assert.equal(m.catalogBytes,pin.catalogBytes);
    assert.equal(m.headerBytes,pin.headerBytes);
    assert.deepEqual(m.views,model.shards.map(s=>s.bytes));
  }
  for(const r of [lifecycle,chat,withdraw]){
    assert.deepEqual(r.worker,reference.worker);
    assert.equal(r.wasmSha256,reference.wasmSha256);
  }
  for(const field of ['headers','weights','binding','equations'])assert.deepEqual(lifecycle[field],reference[field]);
  assert.deepEqual(Object.keys(lifecycle.runs),Object.keys(reference.runs));
  for(const [name,control] of Object.entries(reference.runs)){
    const r=lifecycle.runs[name];
    for(const field of ['operands','scores','usage'])assert.deepEqual(r[field],control[field],name+' '+field);
    for(const key of ['routeMacs','transportColumns'])assert.equal(r.pins[key],control.pins[key]);
    assert.equal(r.unconfirmed,0);
    assert(r.elapsedMs>0&&Number.isFinite(r.elapsedMs));
    for(const key of ['sourceBytes','runtimePeakBytes','transportPeakBytes'])assert(nonnegative(r[key]));
    verifyPins(r.pins);
  }
  assert.equal(lifecycle.runs.repeat.sourceBytes,0);
  for(const key of ['text','request','usage'])assert.deepEqual(chat[key],stream[key]);
  assert(chat.firstMs>0&&chat.totalMs>=chat.firstMs);
  assert.equal(withdraw.aborted,true);
  assert.equal(withdraw.queued,'AbortError');
  assert.equal(withdraw.outcome,'cancelled');
  for(const row of [withdraw.withdrawn,withdraw.survivor]){
    verifyPins(row);
    assert(row.operandPins>0);
  }
  for(const key of ['scores','usage'])assert.deepEqual(withdraw[key],reference.runs.cold[key]);
  assert.deepEqual(damage,{rejected:'Fixed extent identity mismatch',
    kind:'first logical payload byte',catalog:pin.catalog});
}

export function evidence(dir){
  const get=key=>read(dir,key);
  const mounts=Object.fromEntries(['lifecycle','stream','withdraw','damage'].map(k=>[k,get(k+'-mount')]));
  return {pin:get('pin'),lifecycle:get('lifecycle'),chat:get('stream'),withdraw:get('withdraw'),damage:get('damage'),mounts};
}
export function plan(dir){
  const proof=evidence(dir);
  verifyEvidence(proof);
  const {pin,lifecycle,chat,withdraw,damage,mounts}=proof;
  const files=['prism/obligations/volume.mjs','prism/obligations/support.mjs','src/prism/volume.mjs',
    'tools/probe-browser.mjs','tools/linear-use/lifecycle.mjs','tools/ready/stream.mjs',
    'tools/interleave/withdraw.mjs','tools/pins/withdraw.mjs','test/browser-volume.test.mjs',
    'test/browser-volume-receipt.test.mjs',
    ...['export.py','link.mjs','probe.mjs','qualify.sh','verify.mjs'].map(k=>'tools/volume/'+k)];
  const sources=files.map(path=>[path,identity(readFileSync(path,'utf8'))]);
  const steps=[];
  function record(id,requires,value){steps.push({id,requires,payloadKappa:identity(value)});}
  record('source',[],{sources,model,reference,stream});
  record('placement',['source'],{relation:placement(),pin});
  record('mount',['placement'],mounts);
  record('lifecycle',['mount'],lifecycle);
  record('stream',['mount'],chat);
  record('withdraw',['mount'],withdraw);
  record('integrity',['mount'],damage);
  record('equivalence',['lifecycle','stream','withdraw','integrity'],{worker:lifecycle.worker,root:pin.root});
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export function replay(dir){
  const graph=plan(dir);
  assert.deepEqual(read(dir,'graph'),graph);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='prepare')writeRecord(join(dir,'graph.json'),plan(dir));
  else if(action==='issue')writeRecord(join(dir,'equivalence.json'),await issue(plan(dir)));
  else console.log(replay(dir));
}
