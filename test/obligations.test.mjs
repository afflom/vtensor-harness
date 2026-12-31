import test from 'node:test';
import assert from 'node:assert/strict';
import {compileIntent,identity} from '../src/prism/intent.mjs';
import {frontierRead,operandFrontier} from '../src/prism/obligations.mjs';
import {buildObligations} from '../tools/build-obligations.mjs';
import {relation} from '../tools/frontier/relation.mjs';
import reference from '../prism/concurrent-products.json' with {type:'json'};

const freeze=Object.freeze;
const {routes,operands}=relation();
const scope=freeze({}),operations=freeze(['contract']);
const grant=freeze({scope,operations,key:identity({authority:reference.weights})});
const views=operands.map(({from,end},index)=>{
  const operand=reference.coordinates[index],byteLength=end-from;
  return freeze({scope,operand,byteLength,port:0,operation:operations[0],semantics:reference.program,
    representation:identity({program:reference.program,byteLength}),inputs:freeze([operand,null]),
    lease:identity({index,generation:'test'}),access:'immutable',live:()=>true,
    quote:width=>({bytes:width,cost:byteLength,unit:'encoded-bytes'})});
});
const requests=routes.flatMap((route,activation)=>route.map((index,slot)=>{
  const {operation,semantics,operand}=views[index];
  const bindings={operand,input:identity({activation})};
  const intent=compileIntent({nodes:[{id:'row',operation,semantics,inputs:Object.keys(bindings)}],
    outputs:['row']},bindings,identity({activation,route}));
  const invocation=identity({activation,slot});
  return freeze({intent,key:intent.results[0],invocation,index});
}));
const reads=requests.map(r=>frontierRead(r.invocation,r.intent.steps[0],views[r.index],grant));
const {record,bytes}=buildObligations(reads);
const {uses,views:bound,facts}=record.manifest;
const pins=new Set(uses.map(u=>u.held));
const established=freeze(facts.filter(f=>!pins.has(f)));
const shared=requests.filter(r=>requests.some(s=>s!==r&&s.index===r.index));

function fixture(overrides={}){
  const batches=[];
  let free=requests.length;
  const host={operations,invocation:r=>r.invocation,bind:r=>views[r.index],authorize:()=>grant,
    ready:(_r,step)=>[step.prior,...step.operands],snapshot:()=>established,
    workspace:{available:()=>free,acquire(bytes,view){
      free-=bytes;
      return {view,bytes,release(){free+=bytes;}};
    }},
    execute(view,batch){
      batches.push(view);
      return batch.map(r=>({ok:true,value:r.invocation}));
    },...overrides};
  return {frontier:operandFrontier(record,bytes,record.wasm,host),batches,free:()=>free};
}

test('the compiled route feeds the existing arbiter and preserves each private output',async()=>{
  const {frontier,batches,free}=fixture();
  assert.equal(uses.length,reference.observation.requests);
  assert.equal(bound.length,reference.observation.distinct);
  const results=await Promise.all(requests.map(r=>frontier.submit(r)));
  assert.deepEqual(results,requests.map(r=>({state:'complete',key:r.key,value:r.invocation})));
  assert.equal(batches.length,reference.observation.distinct);
  assert.equal(batches.reduce((n,v)=>n+v.byteLength,0),reference.observation.sharedLogicalBytes);
  assert.equal(free(),requests.length);
});

test('revocation cannot release a shared view before the physical read drains',async()=>{
  const a=shared[0],b=shared.find(r=>r!==a&&r.index===a.index);
  const use=uses.find(u=>u.consumer===reads[requests.indexOf(a)].consumer);
  let facts=established;
  const entered=Promise.withResolvers(),release=Promise.withResolvers();
  const {frontier}=fixture({snapshot:()=>facts,async execute(_v,batch,_lease,control){
    entered.resolve();
    await release.promise;
    assert.deepEqual(control.live(),[false,true]);
    return batch.map(r=>({ok:true,value:r.invocation}));
  }});
  const done=Promise.all([frontier.submit(a),frontier.submit(b)]);
  await entered.promise;
  facts=freeze(established.filter(key=>key!==use.permit));
  const pinned=()=>frontier.inspect().some(o=>o.op==='pinned'&&o.key===use.view);
  assert(pinned());
  assert.equal((await frontier.submit(freeze({...b}))).state,'denied');
  release.resolve();
  assert.deepEqual((await done).map(x=>x.state),['denied','complete']);
  assert(!pinned());
});

test('a mismatched lease, changed grant or missing publication prevents issue',async()=>{
  const request=requests[0],view=views[request.index];
  for(const overrides of [
    {bind:()=>freeze({...view,lease:identity('replaced')})},
    {bind:()=>freeze({...view,access:'writer'})},
    {authorize:()=>freeze({...grant,key:identity('replaced')})},
    {snapshot:()=>freeze(established.filter(f=>!bound.some(v=>v.verified===f)))}
  ]){
    const {frontier,batches}=fixture(overrides);
    assert.equal((await frontier.submit(request)).state,'denied');
    assert.equal(batches.length,0);
  }
  assert.throws(()=>fixture({snapshot:()=>[]}).frontier.inspect(),/immutable/);
});
