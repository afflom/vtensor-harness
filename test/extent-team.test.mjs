import {test} from 'node:test';
import assert from 'node:assert/strict';
import {team} from '../tools/extent-team/team.mjs';
import {partition} from '../tools/extent-team/partition.mjs';
import {derive,validate} from '../tools/extent-team/catalog.mjs';
import catalog from '../prism/extent-team/catalog.json' with {type:'json'};
import parent from '../prism/segments/catalog.json' with {type:'json'};
import {resolveExtents} from '../native/activation/domain.mjs';
import {evidencePool} from '../tools/activation/snapshots.mjs';
import {payloadKappa,payloadReady} from '../src/prism/payload.mjs';
import {identity} from '../src/prism/intent.mjs';
await payloadReady;

test('fixed proof partitions cover every admitted byte once across gaps and tails',async()=>{
  const data=Uint8Array.from([1,2,3,4,5,6,7,8]);
  const ranges=[[0,3],[4,data.length]],kappa=payloadKappa(data.filter((_,i)=>i!==3));
  for(let width=1;width<=data.length;width++){
    const stream=async function*(a,b){for(let i=a;i<b;i++)yield data.slice(i,i+1);};
    assert.deepEqual(await derive(stream,{ranges,kappa},width),
      partition(ranges,width).map(([a,b])=>payloadKappa(data.slice(a,b))));
  }
  for(const bad of [[[2,4],[3,5]],[[3,3]],[[2,1]],[[-1,0]]])assert.throws(()=>partition(bad,1));
  assert.throws(()=>partition(ranges,0));
  await assert.rejects(derive((a,b)=>[data.slice(a,b-1)],{ranges,kappa},2));
  await assert.rejects(derive((a,b)=>[data.slice(a,b)],{ranges,kappa:payloadKappa(data)},2));
});
test('the deployed proof forest closes over the original ordered complement',()=>{
  const jobs=validate(catalog);
  assert.equal(new Set(jobs.map(j=>j.coordinate)).size,jobs.length);
  for(const [shard,{ranges}] of parent.shards.entries()){
    const spans=jobs.filter(j=>j.shard===shard).sort((a,b)=>a.start-b.start);
    for(const [start,end] of ranges){
      let pos=start;
      while(pos<end){
        const part=spans.shift();assert.equal(part.start,pos);pos+=part.bytes;
      }
      assert.equal(pos,end);
    }
    assert.equal(spans.length,0);
  }
  const {key,...bad}=structuredClone(catalog);
  bad.shards[0].pop();
  assert.throws(()=>validate({...bad,key}));
  assert.throws(()=>validate({...bad,key:identity(bad)}));
});
function exercise(width){
  const jobs=[1,2,3,4].map((n,index)=>({shard:0,start:index,bytes:1,coordinate:index,kappa:payloadKappa(Uint8Array.of(n))}));
  const opened=new Set();
  const counts={reads:0,created:0,peak:0};
  const run=team(jobs,width,evidencePool,resolveExtents,()=>{
    const port={
      postMessage(blob){
        counts.reads++;
        setImmediate(async()=>{
          const data=new Uint8Array(await blob.arrayBuffer());
          port.onmessage?.({data:{bytes:data.length,kappa:payloadKappa(data)}});
        });
      },
      terminate(){assert(opened.delete(port));}
    };
    counts.created++;opened.add(port);counts.peak=Math.max(counts.peak,opened.size);
    return port;
  });
  return {run,counts,opened,jobs};
}
const input=()=>new Blob([Uint8Array.of(1,2,3,4)]);
test('ports retire after the last join, verified Blob results outlive the ports',async()=>{
  for(const width of [1,2,3,4,5]){
    const {run,counts,opened,jobs}=exercise(width);
    const blob=input();
    const results=await Promise.all([run([blob]),run([blob])]);
    assert.deepEqual(results[0],results[1]);
    assert.deepEqual(results[0].map(p=>p.kappa),jobs.map(p=>p.kappa));
    assert.equal(counts.created,Math.min(width,jobs.length));
    assert.equal(opened.size,0);
    await run([blob]);
    assert.equal(counts.reads,jobs.length);
    await run([input()]);
    assert.equal(counts.reads,jobs.length*2);
    assert.equal(opened.size,0);
  }
});
test('withdrawal preserves a co-owner, complete cancellation never publishes a proof',async()=>{
  const {run,counts,opened,jobs}=exercise(2),blob=input(),a=new AbortController();
  const first=run([blob],a.signal),second=run([blob]);a.abort();
  await assert.rejects(first,{name:'AbortError'});await second;
  assert.equal(counts.reads,jobs.length);assert.equal(opened.size,0);
  const next=input(),b=new AbortController();
  const active=run([next],b.signal);b.abort();
  await assert.rejects(active,{name:'AbortError'});
  const before=counts.reads;
  await run([next]);
  assert.equal(counts.reads-before,jobs.length);
  assert.equal(opened.size,0);
});
test('corruption, truncation and a pre-cancelled reader release their lanes',async()=>{
  const {run,opened}=exercise(2);
  await assert.rejects(run([new Blob([Uint8Array.of(1,2,3,0)])]),/identity mismatch/);
  await assert.rejects(run([input().slice(0,3)]),/Incomplete/);
  await assert.rejects(run([input()],AbortSignal.abort()),{name:'AbortError'});
  assert.equal(opened.size,0);
  await run([input()]);
  assert.equal(opened.size,0);
});
test('an equal-sized permutation fails even when all individual payloads are present',async()=>{
  const {run,opened}=exercise(2);
  await assert.rejects(run([new Blob([Uint8Array.of(2,1,3,4)])]),/identity mismatch/);
  assert.equal(opened.size,0);
  const file=new File([Uint8Array.of(1,2,3,4)],'weights');
  const other=new File([Uint8Array.of(1,2,3,0)],file.name,{lastModified:file.lastModified});
  await run([file]);
  await assert.rejects(run([other]),/identity mismatch/);
  await run([file]);
  assert.equal(opened.size,0);
});
