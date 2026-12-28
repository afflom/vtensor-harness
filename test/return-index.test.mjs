import test from 'node:test';
import assert from 'node:assert/strict';
import {residency,quote} from '../src/prism/residency.mjs';

// A brute-force oracle prices each contiguous run independently. A hole
// needs no transfer. A locked offer separates runs. Earlier starts win ties.
function oracle(plan,size){
  const hole=plan.findIndex(b=>b.hole&&b.width>=size);
  if(hole!==-1)return [];
  let best;
  for(let i=0;i<plan.length;i++){
    const victims=[];
    let bytes=0,unknown=0,micros=0,distance=Infinity;
    for(let j=i;j<plan.length;j++){
      const b=plan[j];
      if(b.pinned)break;
      if(!b.hole){
        victims.push(j);
        for(const cost of [b.write,b.restore]){
          if(cost===null)unknown++;
          else micros+=cost;
        }
        distance=Math.min(distance,b.next);
      }
      bytes+=b.width;
      if(bytes<size)continue;
      if(!best||unknown<best.unknown||unknown===best.unknown&&
         (micros<best.micros||micros===best.micros&&distance>best.distance))
        best={unknown,micros,distance,victims};
      break;
    }
  }
  return best?.victims;
}

function check(plan,size){
  const capacity=plan.reduce((sum,b)=>sum+b.width,0);
  const pool=residency(capacity),retired=[],probes=new Map();
  pool.map(1,capacity,()=>assert.fail('unexpected read'));
  const spans=plan.map(b=>pool.acquire(b.width));
  for(const [i,b] of plan.entries()){
    const ptr=spans[i];
    if(b.hole){pool.vacate(ptr);continue;}
    const p=pool.claim(b.width,()=>{
      probes.set(i,(probes.get(i)??0)+1);
      return {write:b.write,restore:b.restore};
    },()=>{retired.push(i);pool.vacate(ptr);},ptr,true);
    if(!b.pinned)pool.unpin(p);
    pool.demand(p,b.next);
  }
  const want=oracle(plan,size);
  if(!want)assert.throws(()=>pool.acquire(size),/Insufficient/);
  else pool.acquire(size);
  assert.deepEqual(retired,want??[]);
  for(const n of probes.values())assert.equal(n,1,'overlapping intervals must share the quote');
}

test('priced interval reduction agrees with exhaustive starts across pins, holes and unknown transfers',()=>{
  const states=[{write:1,restore:2,next:8},{write:null,restore:0,next:1},
    {write:0,restore:0,next:3},{write:0,restore:null,next:5},
    {write:2,restore:1,next:2},{pinned:true,next:1}];
  // Include a leading hole, two isolated holes, and a final paid suffix.
  for(const a of states)for(const b of states)for(const c of states){
    const plan=[{hole:true,width:1},{...a,width:3},{...b,width:1},
      {hole:true,width:2},{...c,width:2},{...a,width:1},{hole:true,width:1},{...b,width:4}];
    for(let size=1;size<=plan.reduce((s,b)=>s+b.width,0);size++)check(plan,size);
  }
});

test('a disclosure invalidates free spans and a new schedule reopens them without changing order',()=>{
  const pool=residency(4),retired=[];
  pool.map(1,4,()=>assert.fail());
  const offers=pool.prepare(4,1).map(ptr=>pool.claim(1,()=>({write:0,restore:0}),
    ()=>{pool.vacate(ptr);retired.push(ptr);},ptr,true));
  pool.unlock();
  pool.demand(offers[0],1);
  pool.demand(offers[2],2);
  // Even zero measured time is distinguished by the next dependency.
  assert.equal(pool.purchase(2,()=>true),undefined);
  pool.schedule();
  assert.equal(pool.purchase(2,()=>true),1);
  assert.deepEqual(retired,[1,2]);
});

test('a return interval is measured in provider visits, separately from the next disclosed use',()=>{
  const pool=residency(2);
  pool.map(1,2,()=>assert.fail());
  const [a,b]=pool.prepare(2,1).map(ptr=>pool.claim(1,
    ()=>({write:0,restore:7}),()=>pool.vacate(ptr),ptr,true));
  pool.unlock();
  let tick=11;
  const clock=()=>tick;
  pool.demand(a,1);
  pool.observe(a,4,clock);
  assert.deepEqual(quote(a),{unknown:0,micros:7,distance:7});
  pool.demand(a,2);
  assert.equal(quote(a).distance,2);
  pool.schedule();
  tick+=3;
  assert.equal(quote(a).distance,4);
  pool.observe(b,5,clock);
  assert.equal(pool.purchase(1,()=>true),undefined);
  tick+=9;
  assert.equal(quote(a).distance,1);
  assert.throws(()=>pool.observe(a,tick,clock),/Invalid residency observation/);
  assert.equal(pool.acquire(1),1);
});
