import test,{after} from 'node:test';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,symlinkSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {fixturePool} from '../tools/fixture-pool.mjs';
import {request} from '../tools/browser-transit-contract.mjs';
import proof from '../prism/browser-transit-flow.json' with {type:'json'};
import {phases} from '../tools/route-phases.mjs';
import evidence from '../prism/browser-transit.json' with {type:'json'};
import measurements from '../prism/browser-fold.json' with {type:'json'};
import {viewAddress} from '../src/prism/transport.mjs';

const dir=mkdtempSync(resolve('.test-transit-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
import {control} from '../tools/browser-control.mjs';
control(dir);
const file=join(dir,'gather.mjs');
execFileSync('patch',['--batch','--fuzz=0','-o',file,'-i','tools/browser-transit.patch',join(dir,'src/prism/gather.mjs')]);
for(const dependency of ['transport','cells','payload','simd','admission'])
  symlinkSync(resolve('src/prism/'+dependency+'.mjs'),join(dir,dependency+'.mjs'));
const {tensorGather}=await import(pathToFileURL(file));

function fixture({corrupt,identical=false}={}) {
  const stride=Uint32Array.BYTES_PER_ELEMENT;
  const route=[3,2,0,1,1,1];
  const width=2;
  const {pool,heap,view,refs}=fixturePool(width*stride,width);
  const data=Uint8Array.from({length:stride*route.length},(_,i)=>identical?1:i);
  const physical=data.slice();
  if(corrupt!=null)physical[stride*corrupt]^=1;
  const source=new Blob([physical]), reads=[], receipts=[];
  let waiting=false;
  const gather=tensorGather(async(name,offsets,size,role)=>{
    assert.equal(waiting,false);
    waiting=true;
    assert.equal(size,stride);
    assert.ok(offsets.length<=width);
    reads.push(offsets.map(o=>o/stride));
    return {start:0,length:data.length,retention:width,
      source:reads.length===1?source:undefined,
      projection:{family:'layer',index:0,consumers:3},
      frames:offsets.map(o=>{
        const payload=kappa(data.slice(o,o+size));
        return {payload,view:viewAddress(payload,name,o,size,role)};
      })};
  },receipt=>{
    assert.equal(waiting,receipt.views.length>0);
    waiting=false;
    receipts.push(receipt);
  },pool);
  async function run(ids,visits=route) {
    await gather('projection',0,ids.map(i=>i*stride),stride,'expert',()=>heap,0,visits);
    for(const [j,id] of ids.entries())
      assert.deepEqual(view(j,stride),data.slice(id*stride,(id+1)*stride));
    assert.ok(pool.stats().poolLiveBytes<=width*stride);
  }
  return {run,reads,receipts,refs,stride};
}

test('one disclosed successor borrows the transport grant while the current views stay pinned',async()=>{
  const {run,reads,receipts,stride}=fixture();
  await run([0,1]);
  assert.deepEqual(reads,[[0,1],[3,4]]);
  assert.equal(receipts.length,1);
  await run([3,4]);
  assert.deepEqual(reads,[[0,1],[3,4],[5]]);
  await run([5]);
  assert.deepEqual(receipts.map(r=>r.installedBytes),[2*stride,2*stride,stride]);
  assert.equal(receipts[0].materialized.waitMicros,undefined);
  for(const r of receipts.slice(1))assert.ok(r.materialized.waitMicros>=0);
  // A changed selection must consume the retired route's surviving views.
  await run([5],[0,0,0,0,0,1]);
  assert.equal(reads.length,3);
  assert.equal(receipts.at(-1).installedBytes,0);
});

test('missing ordinals and completed projections create no new transfers',async()=>{
  const {run,reads,receipts}=fixture({identical:true});
  await run([1,5],[0,1,0,0,0,1]);
  assert.deepEqual(reads,[[1,5]]);
  assert.equal(receipts[0].materialized.keys.length,1);
  await run([1,5],[0,1,0,0,0,1]);
  assert.equal(reads.length,1);
});

test('an invalid in-flight payload or route cannot publish, reroute or retry',async()=>{
  for(const corrupt of [3,undefined]){
    const {run,reads,refs,receipts}=fixture({corrupt});
    await run([0,1]);
    const before=refs.slice();
    await assert.rejects(run(corrupt?[3,4]:[3,5]),corrupt?/identity mismatch/:/dependency changed/);
    assert.deepEqual(refs,before);
    assert.equal(receipts.length,1);
    assert.equal(reads.length,2);
  }
});

test('the measured initial graph has no repeated expert payloads and decode settles each transfer',()=>{
  assert.ok(proof.verification.verified);
  assert.deepEqual(proof.verification.contradictions,[]);
  assert.equal(proof.checkpoint.credits,request.initialCredits);
  assert.deepEqual(proof.checkpoint.steps.map(({id,payloadKappa,requires})=>
    ({id,payloadKappa,requires})),request.steps);
  assert.equal(evidence.trace,kappa(readFileSync('prism/route-sample.json')));
  assert.equal(evidence.weights,measurements.weights);
  const {serial,early}=evidence.workers;
  assert.notEqual(serial.application,early.application);
  for(const run of [serial,early]) {
    const c=run.costs;
    assert.equal(run.text,measurements.text);
    assert.equal(run.weights,evidence.weights);
    assert.deepEqual(run.routed,measurements.routed);
    assert.deepEqual(run.phases,phases(run));
    assert.equal(c.unconfirmed,0);
    assert.equal(c.poolPressure,0);
    assert.ok(c.transportPeakBytes<=c.transportReservedBytes);
    assert.equal(c.withinVerifyBytes,0);
    assert.equal(c.firstReadBytes,c.firstVerifyBytes);
    const total=field=>Object.values(run.phases).reduce((n,p)=>n+p[field],0);
    assert.equal(total('reads'),c.localBytes);
    assert.equal(total('restored'),c.withinReadBytes);
    assert.equal(total('borrowed'),c.withinResidentBytes);
    assert.equal(total('firstBytes'),c.firstReadBytes);
    assert.equal(run.phases.initial.restored,0);
    assert.equal(run.phases.initial.borrowed,0);
    assert.equal(total('positions'),run.metrics.promptTokens+run.metrics.outputTokens-1);
  }
  assert.deepEqual(early.phases.initial,serial.phases.initial);
});
