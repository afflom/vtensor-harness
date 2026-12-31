import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileIntent,identity} from '../src/prism/intent.mjs';
import {executionFrontier,partition} from '../src/prism/frontier.mjs';
import {lower,source} from '../tools/frontier/lower.mjs';

const freeze=Object.freeze;
const operation='contract',operand=identity('coefficient'),semantics=identity('ordered');
const scope=freeze({}),operations=freeze([operation]);
const view=freeze({scope,operand,port:0,inputs:freeze([operand,null]),semantics,operation,
  representation:identity('layout'),byteLength:24,live:()=>true,quote:n=>({unit:'encoded-bytes',bytes:n,cost:24})});
function request(x,v=view){
  const bindings={weight:operand,activation:identity(x)};
  const prior=identity({prior:x});
  const intent=compileIntent({nodes:[{id:'y',operation,semantics,inputs:Object.keys(bindings)}],
    outputs:['y']},bindings,prior);
  const control=new AbortController();
  const owner={control,grant:freeze({scope:v.scope,operations}),seen:new Set([...Object.values(bindings),prior])};
  return freeze({intent,key:intent.results[0],owner,signal:control.signal,x,v});
}
function fixture({capacity=Infinity,run=()=>{},overrides={}}={}){
  const calls=[],spans=[];
  let live=0;
  const submit=executionFrontier({operations,bind:r=>r.v,authorize:r=>r.owner.grant,
    ready:r=>r.owner.seen,workspace:{available:()=>capacity===Infinity?Number.MAX_SAFE_INTEGER:capacity-live,
      acquire(n,view){live+=n;assert(live<=capacity);return {bytes:n,view,release(){live-=n;}};}},
    tracer:{startSpan:()=>({setAttributes:a=>spans.push(a),end(){}})},
    async execute(view,batch){
      calls.push(batch.map(r=>r.x));
      await run(batch);
      return batch.map(({x})=>({ok:Number.isFinite(x),value:{x}}));
    },...overrides});
  return {submit,calls,spans,live:()=>live};
}
const states=a=>a.map(r=>r.state);
test('coincident private histories share an immutable operand, never successors',async()=>{
  const {submit,calls,spans,live}=fixture();
  const a=request(2),b=request(4);
  const values=await Promise.all([submit(a),submit(b)]);
  assert.deepEqual(calls,[[2,4]]);
  assert.deepEqual(values.map(r=>r.key),[a.key,b.key]);
  assert.notEqual(a.key,b.key);
  assert.notEqual(values[0].value,values[1].value);
  assert.equal(live(),0);
  assert.equal(spans[0]['prism.frontier.operand_bytes'],view.byteLength);
  assert.equal(spans[0]['prism.frontier.logical_bytes'],view.byteLength*values.length);
  assert(!JSON.stringify(spans).includes(operand));
  await submit(a);
  assert.deepEqual(calls,[[2,4],[2]]);
});
test('independent obligations, revocation epoch, physical scope and complete ordered signature',async()=>{
  const {submit,calls}=fixture();
  const a=request(1),b=request(2),c=request(3),d=request(4);
  a.owner.seen.delete(a.intent.prior);
  b.owner.seen.delete(operand);
  c.owner.grant=freeze({scope,operations:freeze([])});
  d.owner.grant=freeze({scope:freeze({}),operations});
  assert.deepEqual(states(await Promise.all([a,b,c,d].map(submit))),['blocked','blocked','denied','denied']);
  assert.equal(calls.length,0);
  await Promise.all([request(1),request(2,freeze({...view})),request(3,freeze({...view,scope:freeze({})}))].map(submit));
  assert.deepEqual(calls,[[1],[2],[3]]);
  for(const delta of [{semantics:identity('another-law')},{inputs:freeze([operand])},
    {inputs:freeze([operand,identity('wrong')])},{operand:identity('other')},{representation:'unknown'}])
    await assert.rejects(submit(request(1,freeze({...view,...delta}))),/Invalid physical/);
  await assert.rejects(submit(freeze({...a,intent:{...a.intent}})),/Unbound/);
});
test('cancellation, proof withdrawal and a local numerical refusal cannot poison a peer',async()=>{
  const req=[request(0),request(1),request(2),request(3),request(4)];
  const {submit,live,calls}=fixture({run(batch){
    batch[0].owner.control.abort();
    batch[1].owner.grant=freeze({...batch[1].owner.grant});
    batch[2].owner.seen.clear();
  },overrides:{}});
  req[4].owner.control.abort();
  assert.deepEqual(states(await Promise.all(req.map(submit))),['cancelled','denied','blocked','complete','cancelled']);
  assert.deepEqual(calls,[[0,1,2,3]]);
  assert.equal(live(),0);
  const refuse=fixture({overrides:{execute:async()=>[{ok:false},{ok:true,value:1}]}});
  assert.deepEqual(states(await Promise.all([request(1),request(2)].map(refuse.submit))),['failed','complete']);
});
test('an in-flight traversal cannot be joined retroactively, the next frontier can',async()=>{
  const entered=Promise.withResolvers(),leave=Promise.withResolvers();
  const {submit,calls}=fixture({run(){entered.resolve();return leave.promise;}});
  const a=request(1),first=submit(a);
  await entered.promise;
  await assert.rejects(submit(a),/Invalid physical/);
  const rest=[request(2),request(3)].map(submit);
  leave.resolve();
  await Promise.all([first,...rest]);
  assert.deepEqual(calls,[[1],[2,3]]);
});
test('workspace and measured costs set the partition, including non-greedy optima',async()=>{
  const {submit,calls,live}=fixture({capacity:2});
  await Promise.all([1,2,3,4].map(x=>submit(request(x))));
  assert.deepEqual(calls,[[1,2],[3,4]]);
  assert.equal(live(),0);
  assert.equal((await fixture({capacity:0}).submit(request(1))).state,'unplaced');
  const quote=n=>({unit:'micros',bytes:n,cost:[undefined,7,8,14,18][n]});
  assert.deepEqual(partition(4,4,quote).map(o=>o.width),[2,2]);
  assert.deepEqual(partition(4,1,quote).map(o=>o.width),[1,1,1,1]);
  assert.deepEqual(partition(4,9,()=>undefined),[]);
  assert.throws(()=>partition(4,4,()=>({bytes:1,cost:NaN})));
});
test('a rejected physical grant releases scratch and leaves other views runnable',async()=>{
  const {submit,live}=fixture({run:([r])=>{if(r.x===1)throw Error('rejected');}});
  const [bad,ok]=await Promise.allSettled([submit(request(1)),submit(request(2,freeze({...view})))]);
  assert.equal(bad.reason.message,'rejected');
  assert.equal(ok.value.state,'complete');
  assert.equal(live(),0);
  assert.throws(()=>lower(source()+' '),/Unadmitted/);
  assert.match(lower(),/consumer.rejected=true/);
});
test('the physical producer is cancelled only on withdrawal of its last consumer',async()=>{
  const entered=Promise.withResolvers(),exited=Promise.withResolvers();
  const {submit,live}=fixture({overrides:{execute:async(_view,_batch,_lease,owner)=>{
    entered.resolve(owner);
    await exited.promise;
    owner.signal.throwIfAborted();
  }}});
  const a=request(1),b=request(2);
  const answers=[submit(a),submit(b)];
  const owner=await entered.promise;
  a.owner.control.abort();
  assert.equal(owner.signal.aborted,false);
  assert.deepEqual(owner.live(),[false,true]);
  b.owner.control.abort();
  assert.equal(owner.signal.aborted,true);
  exited.resolve();
  assert.deepEqual(states(await Promise.all(answers)),['cancelled','cancelled']);
  assert.equal(live(),0);
});
test('prices use a single dimension and zero demand cannot be inferred from an unknown price',()=>{
  assert.throws(()=>partition(2,2,n=>({bytes:n,cost:n,unit:n===1?'bytes':'micros'})));
  assert.deepEqual(partition(1,0,()=>({bytes:1,cost:1,unit:'bytes'})),[]);
});
test('a physical pin must identify the admitted view and its exact grant',async()=>{
  let released=false;
  const {submit,calls}=fixture({overrides:{workspace:{available:()=>1,
    acquire:bytes=>({bytes,view:freeze({...view}),release(){released=true;}})}}});
  await assert.rejects(submit(request(1)),/Invalid physical/);
  assert.equal(released,true);
  assert.equal(calls.length,0);
});
