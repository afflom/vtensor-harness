import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify} from '../tools/column-loan/review.mjs';

test('Column review keeps the fixed schedule distinct from fresh browser decisions',async()=>{
  const {columnLoan:r}=await qualify(f=>JSON.parse(readFileSync(f)));
  assert.equal(r.eligible,!r.failed.length);
  assert.equal(r.selected,r.eligible?r.wasm:r.base);
  for(const {blocks,uses,candidate,control} of Object.values(r.historical)){
    assert(uses>=blocks);
    assert.equal(candidate.publish,0);
    for(const v of [control,candidate])assert.equal(v.total,v.read+v.write+2*v.publish);
  }
  assert(r.observations.every(r=>r.sourceBytes>0&&r.routeMacs>0&&r.runtimePeakBytes>0));
  assert(r.sites.every(s=>s.current>0&&s.previous>0&&s.copyBytes>0));
});
