import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify} from '../tools/transport-credit/review.mjs';
import {charge} from '../tools/transport-credit/verify.mjs';
import {path} from '../tools/transport-credit/admit.mjs';

test('replay the exact worker and distinguish admitted physical credit from observed acceleration',async()=>{
  const read=f=>JSON.parse(readFileSync(f));
  const {transportCredit:t}=await qualify(read);
  assert.equal(t.eligible,!t.failed.length);
  const control=read(path+'/owner.json').base;
  assert.equal(t.eligible,t.selected!==control.workerSha256);
  const early=t.observations.find(r=>r.early?.jobs>0);
  assert(early);
  const r=read(path+'/'+[early.phase,early.arm,early.task].join('-')+'.json');
  assert.deepEqual(charge(r),early.early);
  for(const change of [c=>c.recycledBytes=c.issuedBytes+1,c=>c.recycledJobs=0,
    c=>c.livePeakBytes=c.transportReservedBytes+1,c=>delete c.transportReservedBytes]){
    const other=structuredClone(r);
    change(other.counters);
    assert.throws(()=>charge(other));
  }
});
