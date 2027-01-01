import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {report} from '../placement/compare.mjs';
import {importTrunk} from '../import-trunk.mjs';
import {identity} from '../../src/prism/intent.mjs';
import baseline from '../../prism/placement/observations.json' with {type:'json'};
import manifest from '../../prism/qwen.json' with {type:'json'};
import plan from '../../prism/residence/demand.json' with {type:'json'};
import reference from '../../prism/trunk.json' with {type:'json'};

export function coverage(trace,spec){
  const observed=report(trace);
  assert.deepEqual(observed,baseline.at(-1));
  assert.equal(identity(spec.operands),plan.operands);
  const byName=new Map(spec.operands.map(w=>[w.name,w]));
  const deferred=new Set(reference.deferred);
  const sources=new Map(manifest.shards.map(s=>[s.sha256,plan.parts.find(p=>p.kappa===s.kappa)]));
  const costs=Object.fromEntries(['header',...Object.keys(plan.counts)].map(k=>
    [k,{requested:0,unique:0,frames:0}]));
  const destinations=trace.headers.map(({dataStart,items,size})=>[
    {start:0,end:dataStart,kind:'header'},
    ...items.map(([name,offset],i)=>{
      const w=byName.get(name);
      assert(w);
      const start=dataStart+offset,end=i+1<items.length?dataStart+items[i+1][1]:size;
      assert.equal(w.bytes,end-start);
      const required=sources.get(w.source).ranges.some(([a,b])=>a<=w.offset&&w.offset+w.bytes<=b);
      const kind=deferred.has(name)?'deferred':required?'required':'conditional';
      return {start,end,kind,address:w.address};
    })]);
  for(const [i,a,,n] of trace.layout){
    let bytes=0;
    for(const span of destinations[i]){
      const first=Math.max(a,span.start),last=Math.min(a+n,span.end);
      if(first>=last)continue;
      bytes+=last-first;
      const cost=costs[span.kind];
      cost.frames++;
      cost.requested+=last-first;
      (span.intervals??=[]).push([first,last]);
    }
    assert.equal(bytes,n);
  }
  for(const span of destinations.flat()){
    let lower=span.start;
    for(const [first,last] of (span.intervals??[]).sort((a,b)=>a[0]-b[0])){
      costs[span.kind].unique+=Math.max(0,last-Math.max(lower,first));
      lower=Math.max(lower,last);
    }
  }
  assert.equal(Object.values(costs).reduce((sum,c)=>sum+c.requested,0),observed.delivered);
  const indexed=destinations.flat().filter(s=>s.kind==="conditional"&&s.intervals).map(
    ({address,start,end,intervals})=>({address,bytes:end-start,requested:intervals.reduce((n,[a,b])=>n+b-a,0)}));
  return {order:observed.order,rewritten:identity(trace.headers),costs,indexed};
}
if(import.meta.main){
  const [build,file]=process.argv.slice(2);
  const {spec,report:bound}=await importTrunk(build);
  assert.deepEqual(bound,reference);
  console.log(JSON.stringify(coverage(JSON.parse(readFileSync(file)),spec),null,2));
}
