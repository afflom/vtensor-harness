import assert from 'node:assert/strict';
import {verifySample as previous} from '../extent-team/observe.mjs';
import parent from '../../prism/extent-team/lifecycle.json' with {type:'json'};
import catalog from '../../prism/loader/catalog.json' with {type:'json'};
export function verifySample(sample){
  const {binding}=sample;
  const reader=binding.modules['weight-reader'];
  assert.notEqual(reader,parent.binding.modules['weight-reader']);
  assert.deepEqual(binding,{...parent.binding,fixedDirectory:catalog.key,
    modules:{...parent.binding.modules,'weight-reader':reader}});
  previous({...sample,binding:parent.binding});
  for(const [name,run] of Object.entries(sample.runs))
    assert.equal(run.operands,parent.runs[name].operands);
}
