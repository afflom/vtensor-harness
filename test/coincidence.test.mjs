import test from 'node:test';
import assert from 'node:assert/strict';
import {coincidence} from '../src/prism/coincidence.mjs';

const demand=(lane,ready,issue,first,last,error=0)=>({
  lane,key:'authorized coordinate',ready,issue,first,last,error,calibrated:false
});
test('ready and unissued, queued and already traversing are different observations',()=>{
  const a=demand(0,0,4,8,20);
  const b=demand(1,3,6,7,9);
  const c=demand(2,5,6,7,9);
  const d=demand(3,8,9,10,11);
  const x=coincidence([a,b,c,d]);
  assert.equal(x.beforeIssue.certain,1);
  assert.equal(x.beforeFirst.certain,2);
  assert.equal(x.afterIssue.certain,2);
  assert.equal(x.concurrentSpans.certain,2);
  assert.equal(coincidence([a,d]).beforeFirst.possible,0);
  assert.equal(coincidence([a,{...b,key:'other'}]).common,0);
});
test('clock uncertainty cannot turn a possible opportunity into a definite one',()=>{
  const a=demand(0,1,3,4,5,2),b=demand(1,5,8,10,11);
  assert.deepEqual(coincidence([a,b]).beforeFirst,{certain:0,possible:1});
  assert.deepEqual(coincidence([a,b]).beforeIssue,{certain:0,possible:0});
});
test('no self-sharing, double use of a single ticket or calibration work',()=>{
  const a=demand(0,0,1,2,3),b=demand(0,4,5,6,7),c=demand(1,0,5,9,10);
  assert.equal(coincidence([a,b]).common,0);
  assert.equal(coincidence([a,b,c]).beforeFirst.certain,1);
  assert.equal(coincidence([c,b,a]).beforeFirst.possible,1);
  assert.equal(coincidence([a,b,{...c,calibrated:true}]).visits,0);
  assert.throws(()=>coincidence([a,b,c,a]));
  assert.throws(()=>coincidence([{...a,issue:-1}]));
});

test('earliest deadline gives the exact number of joins over every placement on a small clock',()=>{
  const intervals=[];
  for(let a=0;a<4;a++)for(let b=a+1;b<=4;b++)intervals.push([a,b]);
  for(const x of intervals)for(const y of intervals)for(const z of intervals){
    const rows=[x,y,z];
    let best=rows.length;
    for(let mask=1;mask<16;mask++){
      if(rows.every(([a,b])=>(mask&((1<<b)-(1<<a)))!==0))
        best=Math.min(best,mask.toString(2).replaceAll('0','').length);
    }
    const value=coincidence(rows.map(([a,b],i)=>demand(i,a,b,b,b+1)));
    assert.equal(value.beforeIssue.possible,rows.length-best);
    assert.equal(value.beforeIssue.certain,value.beforeIssue.possible);
  }
});

test('the Linux witnesses require a shared time horizon and independently checked counters',async()=>{
  const {readFileSync}=await import('node:fs');
  const {compare,admission}=await import('../tools/arrivals/verify.mjs');
  const read=k=>JSON.parse(readFileSync('prism/arrivals/'+k+'.json'));
  const {modelKappa}=admission(read('emission'),read('flow'));
  for(const trial of read('trials')){
    compare(trial,modelKappa);
    for(const mutate of [
      t=>t.isolated.summary.beforeFirst.possible++,
      t=>t.overlap.readers[0].references++,
      t=>t.overlap.readers[0].firstReadyUpperNs=Number.MAX_SAFE_INTEGER,
      t=>t.overlap.readers[0].scores[0][1][0][1]++,
      t=>t.overlap.summary.beforeIssue.certain=t.overlap.summary.visits+1
    ]){
      const candidate=structuredClone(trial);
      mutate(candidate);
      assert.throws(()=>compare(candidate,modelKappa));
    }
  }
});

test('a completed publication is neither a resident hit nor a second grant',async()=>{
  const {earlierPublications}=await import('../tools/arrivals/report.mjs');
  const e={...demand(0,0,1,2,3,1),joined:4,mode:'publish'};
  const future={...demand(1,5,6,7,8),mode:'direct'};
  assert.deepEqual(earlierPublications([future,e,{...e,lane:2}]),
    {direct:1,resident:0,publish:0,indexed:0});
  assert.equal(earlierPublications([e,{...future,ready:4}]).direct,0);
  assert.equal(earlierPublications([e,{...future,lane:0}]).direct,0);
});
