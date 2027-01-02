import test from 'node:test';
import assert from 'node:assert/strict';
import {compare,replay} from '../tools/shell/verify.mjs';
test('verified browser installation binds the source, both delivery paths and the offline response',async()=>{
  assert(await replay('prism/shell'));
});
test('fewer bytes alone cannot qualify a slower release',()=>{
  const control={readyMs:10,isolatedMs:20};
  const candidate={readyMs:9,isolatedMs:21};
  assert.equal(compare([{control,candidate}]).decision.eligible,false);
});
