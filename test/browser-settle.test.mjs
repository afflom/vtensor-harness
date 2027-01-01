import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {replace} from '../tools/ready/lower.mjs';
import {split} from '../tools/settle/observe.mjs';
// Replay the sealed port tests and reuse their real worker codec, grant
// fixture and shared buffer. The only replacement is the compiler under test.
const parent=new URL('./browser-view-owner.test.mjs?settle',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==parent.href)return r;
  const source=replace(Buffer.from(r.source).toString(),
    "from '../tools/view-owner/lower.mjs'","from '../tools/settle/lower.mjs'");
  return {...r,source:source+'\nexport {allocate,frontier,source,key,stride,relative,bytes};'};
}});
const {allocate,frontier,source,key,stride,relative,bytes}=await import(parent)
  .finally(()=>hook.deregister());
const bound=bytes.subarray(relative,relative+stride);

async function afterJoin(){
  const {team,reply,closed}=await allocate();
  const {stage,grant}=await frontier(team);
  const next=stage.consume(grant,key,{relative},stride,team);
  await reply();
  assert.deepEqual(await next,bound);
  assert.equal(team.available(),1);
  assert.equal(stage.pending,0);
  assert.equal(team.stats.demandProofJobs,0);
  return {team,reply,closed,stage,grant};
}
test('a released port owns an unissued read and its proof exactly once',async t=>{
  const {team,reply,stage,grant}=await afterJoin();
  const slice=t.mock.method(Blob.prototype,'slice');
  const read=t.mock.method(Blob.prototype,'arrayBuffer');
  const span={relative};
  const pending=stage.consume(grant,key,span,stride,team);
  assert.equal(slice.mock.callCount(),0);
  assert.equal(team.available(),0);
  assert.equal(stage.pending,0);
  await reply();
  const result=await pending;
  assert.deepEqual(result,bound);
  assert.equal(result.buffer,span.verified.buffer);
  assert.equal(span.verified.verified,key);
  assert.equal(slice.mock.callCount(),1);
  assert.equal(read.mock.callCount(),1);
  assert.equal(team.stats.demandProofJobs,1);
  assert.equal(team.stats.demandProofBytes,stride);
  assert.equal(team.stats.concurrentProofJobs,1);
  assert.equal(team.stats.peerViews,2);
  assert.equal(stage.stats.openedViews,2);
  assert.equal(stage.stats.joinedViews,1);
  assert.equal(stage.stats.joinedBytes,stride);
});
test('an invalid demand proof cannot leak an unverified buffer or start a second read',async t=>{
  const {team,reply,closed,stage,grant}=await afterJoin();
  const read=t.mock.method(Blob.prototype,'arrayBuffer');
  const span={relative};
  const failed=stage.consume(grant,key,span,stride,team);
  await reply({relative:relative+stride});
  await assert.rejects(failed,/Invalid concurrent proof/);
  assert(closed());
  assert.equal(read.mock.callCount(),1);
  assert.equal(span.verified,undefined);
  assert.equal(team.stats.demandProofJobs,0);
  assert.equal(stage.stats.joinedViews,1);
});
test('an existing proof needs no new proof and a busy port cannot admit another reader',async()=>{
  const {team,reply}=await allocate();
  const {dispatch}=await import('../tools/settle/lower.mjs');
  const url=new URL('../tools/ready/transport.mjs?settle',import.meta.url);
  const h=registerHooks({load(path,ctx,next){
    const r=next(path,ctx);
    return path===url.href?{...r,source:dispatch()}:r;
  }});
  const {transport}=await import(url).finally(()=>h.deregister());
  const stage=transport(),grant={source};
  const known={relative,proof:{payload:key,stride}};
  assert.deepEqual(await stage.consume(grant,key,known,stride,team),bound);
  assert.equal(team.available(),1);
  const pending=team.prepare(key,source,relative,stride);
  const newSpan={relative:0};
  assert.deepEqual(await stage.consume(grant,'other',newSpan,stride,team),bytes.subarray(0,stride));
  assert.equal(newSpan.verified,undefined);
  assert.equal(team.stats.demandProofJobs,0);
  await reply();
  await pending;
});
test('an early ticket and a demand receipt cannot claim the same read',()=>{
  assert.deepEqual(split(7,4,2,3,5,2),{early:2,late:3,owner:2,localDemand:0,sharedDemandMin:0,sharedDemandMax:0});
  assert.throws(()=>split(7,4,2,4,6,1));
  assert.throws(()=>split(7,4,2,3,4,2));
  assert.throws(()=>split(7,4,2,3,5,3));
});
test('provider termination wakes an outstanding demand and rejects late delivery',async()=>{
  const {team,reply,closed,stage,grant}=await afterJoin();
  const span={relative};
  const pending=stage.consume(grant,key,span,stride,team);
  const reason=Error('withdrawn provider');
  const drained=assert.rejects(pending,e=>e===reason);
  team.stop(reason);
  await drained;
  assert(closed());
  await reply();
  assert.equal(span.verified,undefined);
  assert.equal(stage.pending,0);
  assert.equal(team.stats.demandProofJobs,0);
  await assert.rejects(stage.consume(grant,key,span,stride,team),e=>e===reason);
});
