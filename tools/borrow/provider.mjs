// Bind the numerical change to the predecessor and the backend actually
// packaged in the Linux runtime. All other execution obligations survive.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {readObjects} from '../../node_modules/prism-code/src/uorc.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {runtimeAsset} from '../stream/host.mjs';
import {stateEdge} from './state.mjs';
import checked from '../../prism/packed-comparison.json' with {type:'json'};
import {coordinates} from '../../native/borrow/lower.mjs';

export function backend(file,build,prior,model){
  const {execution:{schedule},runtime}=prior;
  const next=model.facets.desiredState;
  const {borrow,routed}=next.execution.schedule;
  const {state,output,...proof}=borrow;
  assert.deepEqual(state,stateEdge(prior,next,{output,...proof},checked.checked));
  assert.equal(output,identity(proof));
  assert.equal(proof.input,schedule.continuous.output);
  assert.deepEqual(proof.order,coordinates(readFileSync('native/packed.rs','utf8')));
  for(const name of ['runner','leaves'])assert.equal(proof.changes[name].before,schedule.continuous.updates[name].after);
  for(const {before,after} of Object.values(proof.changes))assert.notEqual(before,after);
  schedule.borrow=borrow;
  schedule.previousProvider=runtime.native.providerSha256;
  assert.notEqual(schedule.routed.backend,routed.backend);
  schedule.routed.backend=routed.backend;
  runtime.native.providerSha256=next.runtime.native.providerSha256;
  assert.notEqual(runtime.native.providerSha256,schedule.previousProvider);
  if(!file)return;
  const [manifest,...parts]=readObjects(runtimeAsset(readFileSync(file),build).runtime);
  const {entries}=JSON.parse(Buffer.from(manifest));
  const ids=entries.flatMap((entry,i)=>entry.path==='lib/libvtensor_backend.so'?[i]:[]);
  assert.equal(ids.length,1);
  const [i]=ids;
  assert.equal(entries[i].kappa,routed.backend);
  assert.equal(kappa(parts[i]),routed.backend);
  assert.equal(createHash('sha256').update(parts[i]).digest('hex'),runtime.native.providerSha256);
}
