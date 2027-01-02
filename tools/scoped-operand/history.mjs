// Reject a new label for an already tested executable. Require the same
// checkpoint leaves, widths and output digests as the independent trials.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
const files=['coefficient-grant/block-rows','coefficient-grant/group-rows',
  'coefficient-grant/rows','coefficient-stream/rows'];
const trials=files.map(f=>JSON.parse(readFileSync('prism/'+f+'.json')));
export function distinct(key){
  assert.match(key,/^[0-9a-f]{64}$/);
  for(const {modules} of trials)
    assert(!modules.some(p=>p.module===key),'Already measured executable');
}
export function compare({modules,records}){
  distinct(modules[1].module);
  const observations=r=>r.map(({times,...e})=>e);
  const results=observations(records);
  return trials.map((t,i)=>{
    assert.deepEqual(t.modules[0],modules[0]);
    assert.deepEqual(observations(t.records),results);
    return {trial:files[i],module:t.modules[1].module,reference:identity(results)};
  });
}
