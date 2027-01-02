import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify} from '../tools/packed-order/review.mjs';

test('Packed order review prices fresh requests separately from isolated shape timing',async()=>{
  const {packedOrder:r}=await qualify(f=>JSON.parse(readFileSync(f)));
  assert.equal(r.eligible,!r.failed.length);
  assert.equal(r.selected,r.eligible?r.wasm:r.base);
  assert.deepEqual(new Set(r.plans.map(p=>p.name)),new Set(r.isolated.map(p=>p.name)));
  assert.equal(r.isolated.reduce((sum,p)=>sum+p.shapes,0),r.coverage.shapes);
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
