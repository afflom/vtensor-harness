import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify} from '../tools/scale-domain/review.mjs';
import {account} from '../tools/graph-cost/account.mjs';
import {read} from '../tools/headers/verify.mjs';

test('Scale domain review prices fresh requests separately from isolated shape timing',async()=>{
  const {scaleDomain:r}=await qualify(f=>JSON.parse(readFileSync(f)));
  assert.equal(r.eligible,!r.failed.length);
  assert.equal(r.selected,r.eligible?r.wasm:r.base);
  assert.deepEqual(new Set(r.law.families.map(p=>p.name)),new Set(r.isolated.map(p=>p.name)));
  assert.equal(r.isolated.reduce((sum,p)=>sum+p.shapes,0),r.coverage.shapes);
  const phases=Object.assign({},...['prefill','stream'].map(k=>account(read('prism/graph-cost',k))));
  const {families,common}=r.singleton;
  const matched=families.filter(f=>f.wins===f.matrices);
  assert.equal(common?.sites.length??0,matched.length);
  for(const [key,part] of Object.entries(phases)){
    const sum=items=>items.reduce((n,f)=>n+f.phases[key].coveredUs,0);
    assert.equal(sum(families),r.intervals.phases[key].coveredUs);
    if(!common)continue;
    const names=new Set(common.sites.map(s=>s.name));
    const covered=part.clocks.filter(r=>names.has(r.name)).reduce((n,r)=>n+r.dispatch,0);
    assert.equal(covered,sum(matched));
    assert.equal(common.phases[key].otherUs,part.total-covered);
  }
  for(const phase of Object.values(r.intervals.phases)){
    assert.equal(phase.totalUs,phase.coveredUs+phase.otherUs);
  }
  assert(r.observations.every(o=>o.sourceBytes>0&&o.routeMacs>0&&o.runtimePeakBytes>0));
  for(const {workload,clock,control,candidate,pairs} of r.means){
    for(const [name,value] of Object.entries({control,candidate})){
      const records=r.observations.filter(x=>x.id.endsWith('-'+name+'-'+workload));
      assert.equal(records.length,pairs);
      const time=r=>clock==='afterFirstMs'?r.elapsedMs-r.firstMs:r[clock];
      assert.equal(records.reduce((t,r)=>t+time(r),0)/pairs,value);
    }
  }
});
