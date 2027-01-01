import test from 'node:test';
import assert from 'node:assert/strict';
import {fold} from '../prism/obligations/visits.mjs';
import {derive,dispatch,prices} from '../tools/visit-price/lower.mjs';
import {frontier} from '../src/prism/route-frontier.mjs';
import projection from '../prism/linear-use/projection.json' with {type:'json'};

const {work,generated}=derive();
const {width}=projection.plan.placement;
const make=({init,accumulate,fields})=>Function('inputs',
  init+'for(const [columns,raw,rank] of inputs){'+accumulate+'}return {'+fields+'};');
const evaluate=make(generated);

// Independent traversal of the published strip loop. Publication is
// exclusive to the first strip. Borrowing survives all strips.
function oracle(entries,span){
  const counts={direct:0,shared:0,writers:0,readers:0,written:0,borrowed:0};
  for(const [columns,raw,rank] of entries){
    for(let col=0;col<columns;col+=span){
      const count=Math.min(span,columns-col);
      if(rank&&!raw){counts.readers++;counts.borrowed+=count;}
      else if(rank&&col===0){counts.writers++;counts.written+=count;}
      else if(count===1)counts.direct++;
      else counts.shared++;
    }
  }
  return counts;
}
test('the generated workload matches every strip residue in every admitted descriptor mode',()=>{
  for(const span of [1,width]){
    const run=make(fold(work,span));
    for(let n=1;n<=span*3+1;n++){
      for(const mode of [[true,false],[false,true],[true,true]]){
        const entries=[[n,...mode]];
        assert.deepEqual(run(entries),oracle(entries,span));
      }
    }
  }
  assert.throws(()=>fold(work,0));
  assert.throws(()=>fold(structuredClone(work),width));
});

test('equivalent visit counts can price distinct ordered routes without merging computations',()=>{
  const a=[[2,true,false],[4,true,false]],b=[[3,true,false],[3,true,false]];
  assert.deepEqual(evaluate(a),evaluate(b));
  assert.deepEqual(evaluate(a),evaluate(a.toReversed()));
  assert.notDeepEqual(evaluate(a),evaluate([[1,true,false],[5,true,false]]));
  assert.notDeepEqual(evaluate(a),evaluate([[2,true,true],[4,true,false]]));
  assert.notDeepEqual(evaluate([[2,true,true]]),evaluate([[2,false,true]]));
  assert.notDeepEqual(evaluate([[2,true,true],[4,true,false]]),
    evaluate([[4,true,true],[2,true,false]]));
});

const {joinCosts}=await import('data:text/javascript,'+encodeURIComponent(prices()));
const body=dispatch();
const transport=Function('frontier','joinCosts',body.slice(body.indexOf('export function transport'))
  .replace('export function','return function'))(frontier,joinCosts);
test('complete joins cross a shape boundary only with matching physical work',async()=>{
  const a=new Blob(['abcd']);
  const source={source:a,start:0,length:a.size,proofs:new Map(),capacity:2,retention:2,spare:0};
  const team={available:()=>0};
  const seen=[];
  const t=transport(()=>({prepare:true}),(s,i)=>i,blob=>blob.arrayBuffer());
  async function run(counts,modes){
    t.extend(source,[...counts,1,1],[0,1],1,new Map(),team,null,null,modes);
    const spans=new Map([[2,{relative:2}],[3,{relative:3}]]);
    assert(t.match(source,spans));
    for(const [i,span] of spans){
      const bytes=await t.consume(source,i,{...span,proof:true},1,team);
      seen.push(bytes[0]);
    }
    t.extend(source,null,[2,3],1,new Map(),team);
  }
  await run([2,4],[[10,0],[20,0]]);
  await run([4,2],[[30,0],[40,0]]);
  assert.equal(t.stats.pricedJoins,0);
  await run([3,3],[[50,0],[60,0]]);
  assert.equal(t.stats.pricedJoins,1);
  await run([1,5],[[70,0],[80,0]]);
  await run([3,3],[[90,100],[110,0]]);
  assert.equal(t.stats.pricedJoins,1);
  assert.deepEqual(seen,Array.from(new TextEncoder().encode('cd'.repeat(5))));
  assert.equal(t.stats.requestedViews,seen.length);
  assert.equal(t.stats.issuedBytes,t.stats.joinedBytes);
  assert.equal(t.stats.routeMacs,0);
  assert.throws(()=>t.extend(source,[1,1,1,1],[0],1,new Map(),team,null,null,[[0,0]]),/Unbound visit/);
});

test('a price for one dispatch cannot price ten operands or cross a changed preparation grant',async()=>{
  let idle=0;
  const team={available:()=>idle};
  const t=transport(()=>({prepare:true}),(s,i)=>i,blob=>blob.arrayBuffer());
  async function run(counts,capacity=1){
    const source={start:0,length:counts.length+1,source:new Blob(['x'.repeat(counts.length+1)]),
      proofs:new Map([[counts.length,true]]),capacity,retention:1,spare:0};
    const offsets=counts.map((_,i)=>i);
    t.extend(source,[...counts,1],offsets,1,new Map(),team);
    const i=counts.length,span={relative:i,proof:true};
    assert(t.match(source,new Map([[i,span]])));
    assert.deepEqual(await t.consume(source,i,span,1,team),new Uint8Array([120]));
    t.extend(source,null,[i],1,new Map(),team);
  }
  await run([100]);await run([100]);await run([100]);
  assert.equal(t.stats.pricedJoins,1);
  await run(Array(10).fill(10));
  await run([100],2);
  idle++;
  await run([100]);
  assert.equal(t.stats.pricedJoins,1);
  assert.equal(t.stats.transportColumns,600);
  assert.equal(t.pending,0);
});

test('a descriptor is bound before publication and no pointer is part of a timing signature',()=>{
  const key=body.slice(body.indexOf('const method=costs.choose('),body.indexOf("if(method==='inline')"));
  assert(key.includes(generated.fields));
  assert(!/pair|descriptors|shapeCounts/.test(key));
  assert.match(key,/sibling,idle,operand\?\.format/);
  assert.match(key,/offsets\.length,columnsUsed,source\.capacity,jobs\.size/);
  const changed=structuredClone(work);
  changed.program.manifest.steps[0].operation='different';
  assert.throws(()=>fold(changed,width));
});

import {learning} from '../prism/obligations/learning.mjs';
test('the learning bound never claims more unused first observations than a complete trace',()=>{
  const methods=derive().alternatives.map(a=>a.mode);
  const profiles=[methods,methods.filter(m=>!derive().alternatives.find(a=>a.mode===m).needsPort),methods];
  const {bound}=learning(methods,profiles);
  const trace=[];
  function check(){
    const counters=Object.fromEntries(methods.map(k=>[k,0]));
    const used=new Set(),state=profiles.map(()=>new Set());
    let priced=0;
    for(const [key,method] of trace){
      counters[method]++;
      if(state[key].size===profiles[key].length){
        used.add(key);
        priced++;
      }
      state[key].add(method);
    }
    const actual=state.reduce((n,s,i)=>n+(used.has(i)?0:s.size),0);
    const {joins,fills,unspent}=bound(counters,priced);
    assert.equal(joins,trace.length);
    assert.equal(fills,trace.length-priced);
    assert(unspent<=actual);
    assert(used.size<=bound(counters,priced).keyLimit);
    if(trace.length===methods.length+profiles.length)return;
    for(const [key,profile] of profiles.entries()){
      const absent=profile.find(m=>!state[key].has(m));
      for(const method of absent?[absent]:profile){
        trace.push([key,method]);check();trace.pop();
      }
    }
  }
  check();
  assert.throws(()=>bound({},0));
  assert.throws(()=>learning([...methods,...methods],profiles));
});
