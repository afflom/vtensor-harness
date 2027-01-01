// Issue an edge for one compiler derivation and one physical provider.
// Bind the admitted numerical law and all unchanged state-bearing inputs.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import checked from '../../prism/packed-comparison.json' with {type:'json'};
export function stateEdge(before,after,proof,results){
  const {output,...definition}=proof;
  assert.equal(identity(definition),output);
  assert.equal(definition.input,before.execution.schedule.continuous.output);
  assert.deepEqual(results,checked.checked);
  assert.deepEqual(Object.keys(proof.changes).sort(),['leaf-x86','leaves','packed','products/symbols','runner']);
  const {routed,previousProvider}=after.execution.schedule;
  const original=before.execution.schedule.routed;
  assert.equal(previousProvider,before.runtime.native.providerSha256);
  assert.deepEqual({...routed,backend:original.backend},original);
  assert.notEqual(routed.backend,original.backend);
  return {path:'lib/libvtensor_backend.so',source:previousProvider,representative:original.backend,
    consumer:routed.backend,proof:output,evidence:identity({results,changes:definition.changes})};
}
