import assert from 'node:assert/strict';
import {verifySample as previous} from '../interleave/observe.mjs';
import reference from '../../prism/interleave/lifecycle.json' with {type:'json'};
import catalog from '../../prism/extent-team/catalog.json' with {type:'json'};
export function verifySample(sample){
  const {binding,wasmSha256,runs}=sample;
  assert.equal(wasmSha256,reference.wasmSha256);
  assert.notEqual(binding.modules.startup,reference.binding.modules.startup);
  assert.deepEqual(binding,{...reference.binding,fixedProof:catalog.key,
    modules:{...reference.binding.modules,startup:binding.modules.startup}});
  previous({...sample,binding:reference.binding});
  for(const [name,run] of Object.entries(runs))
    assert.equal(run.operands,reference.runs[name].operands);
}
