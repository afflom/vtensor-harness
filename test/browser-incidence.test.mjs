import test from 'node:test';
import assert from 'node:assert/strict';
import {intervals,footprint,lifetime,cohorts} from '../prism/obligations/incidence.mjs';
import {partition} from '../prism/obligations/partition.mjs';
import {admission,acquire} from '../tools/incidence/acquisition.mjs';

const leaf=(start,end,at,scope='authority')=>({start,end,at,scope});

test('a retained subview pins every byte until the last consumer retires',()=>{
  const segments=[leaf(0,50,0),leaf(50,60,2),leaf(61,81,1),leaf(81,91,2)];
  const plan=intervals(segments,85);
  assert.deepEqual(footprint(plan,lifetime().charge),{backing:90,unconsumed:60});
  assert.equal(cohorts(segments,85).length,2);
  assert.throws(()=>intervals(segments,49));
  assert.throws(()=>intervals([leaf(0,4,0),leaf(3,5,0)],5));
  assert.equal(intervals([leaf(0,1,0,'a'),leaf(1,2,0,'b')],2).length,2);
});

test('bounded partition agrees with all legal cuts under changes in gaps, order, credit and barriers',()=>{
  for(const order of [[0,1,2,3],[0,2,1,3],[3,0,1,2],[2,3,1,0]]){
    for(let mask=0;mask<8;mask++){
      const leaves=order.map((x,i)=>leaf(x,x+1,i===0?0:(mask&((1<<i)-1))));
      for(const width of [1,2,3,4])for(const space of [1,2,3,4]){
        const candidates=[];
        for(let cut=0;cut<8;cut++){
          if((cut&mask)!==cut)continue;
          const groups=[[]];
          for(const [i,l] of leaves.entries()){
            groups.at(-1).push(l);
            if(cut&(1<<i))groups.push([]);
          }
          if(groups.some(g=>g.length>space))continue;
          let reads=0;
          for(const g of groups){
            let run=0,prev;
            for(const value of g.map(x=>x.start).sort((a,b)=>a-b)){
              if(value!==prev+1||run===width){reads++;run=0;}
              run++;prev=value;
            }
          }
          candidates.push([reads,groups.length]);
        }
        if(!candidates.length){
          assert.throws(()=>partition(leaves,width,space));continue;
        }
        const plan=partition(leaves,width,space);
        assert.deepEqual(plan.groups.flat(),leaves);
        candidates.sort(([a,b],[c,d])=>a-c||b-d);
        assert.deepEqual([plan.requests,plan.groups.length],candidates[0]);
      }
    }
  }
  assert.throws(()=>partition([leaf(1,2,1),leaf(0,1,0)],2,2));
  assert.throws(()=>partition([leaf(0,1,0),leaf(1,2,1,'b')],2,2));
});

function fixture(){
  const uses=[{key:'C',at:0,start:2,end:3,to:0},{key:'A',at:1,start:0,end:1,to:1},
    {key:'B',at:1,start:1,end:2,to:2}];
  const group={uses,batches:[[{start:0,end:3,parts:[1,2,0]}]]};
  return {size:3,transport:3,available:3,groups:[group,{uses:[uses[0]],batches:[[{start:2,end:3,parts:[0]}]]}]};
}
const digest=buf=>new TextDecoder().decode(buf);
test('verified scatter restores numerical order across physical permutation and reuses the same proof',async()=>{
  const seen=[],plan=fixture();
  const run=acquire(new Blob(['ABC']),plan,digest,(...args)=>{seen.push(args);});
  plan.groups[0].uses[0].key='tampered';
  const result=await run;
  assert.equal(result.checks,3);
  assert.equal(result.bytes,4);
  assert.equal(result.reads,2);
  assert.equal(result.copied,4);
  assert.deepEqual(seen,[['C',0,0,1],['A',1,1,1],['B',1,2,1],['C',0,0,1]]);
});
test('an invalid member, cancelled preparation or unadmitted live interval cannot publish a family',async()=>{
  for(const edit of [
    p=>p.transport--,p=>p.available--,p=>p.groups[0].batches[0][0].parts.reverse(),
    p=>p.groups[0].uses[0].to++,p=>p.groups[0].uses[1].at=2,
    p=>p.groups[0].batches[0][0].parts.pop(),
    p=>p.groups[1].uses[0]={...p.groups[1].uses[0],key:'A'}
  ]){
    const plan=fixture();edit(plan);
    assert.throws(()=>admission(plan));
  }
  let issued=0;
  const record=()=>{issued++;};
  await assert.rejects(acquire(new Blob(['A!C']),fixture(),digest,record),/payload/);
  const controller=new AbortController();
  const pending=acquire(new Blob(['ABC']),fixture(),digest,record,controller.signal);
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  await assert.rejects(acquire(new Blob(['ABC']),fixture(),digest,record,controller.signal),{name:'AbortError'});
  assert.equal(issued,0);
});
