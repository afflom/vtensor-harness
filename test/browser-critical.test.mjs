import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {plan,project,transportSource} from '../tools/critical/lower.mjs';
import {replace} from '../tools/ready/lower.mjs';

// Re-run the original authority, corruption, capacity and cancellation
// checks on the actual candidate, then count host calls independently.
const parent=new URL('./browser-joins.test.mjs?critical',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const result=next(path,ctx);
  if(path!==parent.href)return result;
  const source=replace(Buffer.from(result.source).toString(),
    "from '../tools/joins/lower.mjs'","from '../tools/critical/lower.mjs'");
  return {...result,source:source+'\nexport {fixture};'};
}});
const {fixture}=await import(parent).finally(()=>hook.deregister());

test('the shared projection needs neither a new slice nor a second source read',async t=>{
  const slice=t.mock.method(Blob.prototype,'slice');
  const read=t.mock.method(Blob.prototype,'arrayBuffer');
  const {pool,advance,use,stride}=fixture();
  await advance();
  const opened=slice.mock.callCount();
  assert.equal(opened,read.mock.callCount());
  assert.equal(opened,pool.stats().openedViews);
  await use('second',1);
  assert.equal(slice.mock.callCount(),opened);
  assert.equal(read.mock.callCount(),opened);
  assert.equal(pool.stats().openedBytes,opened*stride);
  assert.equal(pool.stats().requestedViews,opened);
  assert.equal(pool.stats().joinedViews,1);
});
test('changing the requested coordinate consumes only a newly authorized view',async t=>{
  const slice=t.mock.method(Blob.prototype,'slice');
  const {pool,advance,use,stride}=fixture();
  await advance();
  const opened=slice.mock.callCount();
  await use('second',2);
  assert.equal(slice.mock.callCount(),opened+1);
  assert.equal(pool.stats().openedViews,opened+1);
  assert.equal(pool.stats().withdrawnBytes,stride);
  assert.equal(pool.stats().joinedViews,0);
});
test('a failed advance does not open a replacement or publish a descriptor',async t=>{
  const {pool,advance,use,words,receipts}=fixture();
  const original=Blob.prototype.arrayBuffer;
  const read=t.mock.method(Blob.prototype,'arrayBuffer',async function(){
    const buffer=await original.call(this);
    if(new Uint32Array(buffer)[0]===28)throw Error('read failed');
    return buffer;
  });
  await advance();
  const opened=read.mock.callCount();
  await assert.rejects(use('second',1),/read failed/);
  assert.equal(read.mock.callCount(),opened);
  assert.equal(pool.stats().operandPins,pool.stats().operandDrains);
  assert.equal(words[3],0);
  assert.equal(receipts.length,3);
});
test('transport projection must preserve all dependencies and ordered consumers',()=>{
  assert.throws(()=>transportSource('changed'));
  assert.throws(()=>project('unbound'));
  const {steps,roots}=plan.manifest;
  const view=steps[roots[0].step];
  const [value,join]=view.args.map(r=>steps[r.step]);
  assert.deepEqual(value.axes,join.bound);
  assert.deepEqual(view.axes.slice(0,-1),value.axes);
});

test('matching is scoped to the exact grant, payload, offset and stride',async()=>{
  const url=new URL('../tools/ready/transport.mjs?current',import.meta.url);
  const h=registerHooks({load(path,ctx,next){
    const r=next(path,ctx);
    return path===url.href?{...r,source:transportSource()}:r;
  }});
  const {transport}=await import(url).finally(()=>h.deregister());
  const grant={source:new Blob(['abbc']),length:4,start:20,capacity:3,retention:3,spare:0,proofs:new Map()};
  const stage=transport((a,b,resident)=>({prepare:!resident}),(_,i)=>'abbc'[i]);
  stage.extend(grant,[1,1,1,1],[20],1,new Set(['c']),{available:()=>0});
  assert.equal(stage.pending,1);
  const span={relative:1},spans=new Map([['b',span]]);
  assert(!stage.match({...grant},spans));
  assert(!stage.match(grant,new Map([['b',{relative:2}]])));
  assert(!stage.match(grant,new Map([['c',span]])));
  assert(stage.match(grant,spans));
  await assert.rejects(stage.consume(grant,'b',span,2),/Unbound transport receipt/);
  assert.equal(stage.pending,1);
  await stage.withdraw();
  assert.equal(stage.pending,0);
  assert.equal(stage.stats.withdrawnBytes,1);
  assert.equal(stage.stats.openedViews,1);
  assert.equal(stage.stats.joinedViews,0);
});
