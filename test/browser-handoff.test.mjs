import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {compile} from '../tools/handoff/definition.mjs';
import {lowered,lane,owner,plan} from '../tools/handoff/lower.mjs';

test('exclusive read, proof and return require the same uninterrupted grant',()=>{
  assert.deepEqual(plan.manifest.release.at(-1),[0,1]);
  assert.throws(()=>compile(lane.replace('const payload=', 'await waitForReader();const payload='),owner));
  for(const phrase of ['if(!lane)return;','!l.pending','!equalKappa(data.payload,task.key)'])
    assert.throws(()=>compile(lane,owner.replaceAll(phrase,' ')));
});

// Bundle the two actual specialized programs. Inject a controllable reader
// and a transferring port so failure cases do not require corrupting a file.
async function bundle(contents){
  const {outputFiles}=await build({stdin:{contents,resolveDir:resolve('tools/pins')},
    bundle:true,format:'iife',globalName:'port',write:false});
  return outputFiles[0].text;
}
const worker=await bundle(lowered.lane),host=await bundle(lowered.owner+"\nexport {payloadReady} from '../../src/prism/payload.mjs';");
const data=Uint8Array.of(8,7,6,5);
async function open(change=()=>{}){
  const {verification,payloadReady}=Function(host+';return port')();
  await payloadReady;
  let reads=0,terminated=false,instances=0;
  class Reader{
    constructor(){instances++;}
    readAsArrayBuffer(blob){
      reads++;
      if(blob.error)throw Error('Unusable input');
      return blob.bytes.slice().buffer;
    }
  }
  const response={postMessage(message,transfer=[]){
    const reply=structuredClone(message,{transfer});
    if(reply.buffer)assert.equal(message.buffer.byteLength,0);
    if(reply.buffer||reply.error)change(reply);
    if(!terminated)peer.onmessage({data:reply});
  }};
  Function('self','FileReaderSync',worker)(response,Reader);
  const peer={terminate(){terminated=true;},postMessage(data){response.onmessage({data});}};
  const team=verification(()=>peer);
  team.admit(2);
  const bytes=new Uint8Array(new SharedArrayBuffer(data.length*2),data.length);
  bytes.set(data);
  const verify=team.batch(2);
  await verify(kappa(data),bytes);
  await verify(kappa(data),bytes);
  assert.equal(reads,0);
  assert.equal(bytes.byteLength,data.length);
  return {team,inspect:()=>({terminated,instances,reads})};
}
const leaf={bytes:data,size:data.length};
test('a port reuses the reader, transfers the verified buffer once and excludes overlapping owners',async()=>{
  const {team,inspect}=await open();
  for(const bytes of [data,data.slice().reverse()]){
    const proof=team.prepare(kappa(bytes),{bytes,size:bytes.length});
    assert.equal(team.prepare(kappa(data),leaf),undefined);
    const receipt=await proof;
    assert.equal(receipt.verified,kappa(bytes));
    assert.deepEqual(new Uint8Array(receipt.buffer),bytes);
  }
  assert.deepEqual(inspect(),{terminated:false,instances:1,reads:2});
  assert.equal(team.stats.concurrentProofJobs,2);
  assert.equal(team.stats.sharedProofJobs,1);
});
test('a failed read, wrong view, replayed id or malformed cost cannot release a receipt',async()=>{
  for(const [source,change] of [
    [{...leaf,error:true}], [{...leaf,size:leaf.size+1}], [{...leaf,bytes:data.slice().reverse()}],
    [leaf,r=>r.id--],[leaf,r=>r.readMicros=-1],[leaf,r=>delete r.readMicros]
  ]){
    const {team,inspect}=await open(change);
    await assert.rejects(team.prepare(kappa(data),source),/Invalid concurrent proof/);
    assert(inspect().terminated);
    assert.equal(team.stats.concurrentProofJobs,0);
    assert.throws(()=>team.prepare(kappa(data),leaf));
  }
});
test('withdrawal while the worker owns a slice invalidates its late reply',async()=>{
  const {team}=await open();
  const task=team.prepare(kappa(data),leaf);
  team.stop(Error('Withdrawn'));
  await assert.rejects(task,/Withdrawn/);
  assert.equal(team.stats.concurrentProofJobs,0);
});

import {watch,counters} from '../tools/handoff/clock.mjs';
test('the probe distinguishes an unreceived digest from unresolved work',()=>{
  const stats=Object.fromEntries(Object.values(counters).map(k=>[k,0]));
  const clock=watch(stats);
  const first=clock.issue();
  assert.equal(first,clock.issue());
  Atomics.add(first,0,2);
  clock.arrive();
  clock.request();
  assert.equal(stats.probeReady,1);
  assert.equal(stats.probeComputed,2);
  assert.equal(stats.probeReceived,1);
  assert.throws(()=>clock.issue(),/Overlapping/);
  clock.arrive();
  const next=clock.issue();
  assert.equal(Atomics.load(next,0),0);
  clock.request();
  Atomics.add(next,0,1);
  clock.arrive();
  assert.equal(stats.probeReady,1);
  assert.equal(stats.probeGroups,2);
  assert.equal(stats.probeIssued,3);
  assert.throws(()=>clock.arrive(),/Duplicate/);
});
