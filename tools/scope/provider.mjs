import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {readObjects} from '../../node_modules/prism-code/src/uorc.mjs';
import {runtimeAsset} from '../stream/host.mjs';
import {advance} from './edge.mjs';
import authority from '../../prism/borrow/emission.json' with {type:'json'};
export function backend(file,build,prior,model,index){
  const {runtime,execution:{schedule}}=model.facets.desiredState;
  const {borrow}=schedule;
  const reader={image:runtime.native.providerSha256,backend:schedule.routed.backend};
  const replacement=advance(authority.validation.prismModel.facets.desiredState,reader,borrow.program,borrow.bindings,index);
  assert.deepEqual(replacement.execution.schedule.borrow,borrow);
  prior.runtime.native.providerSha256=reader.image;
  prior.execution.schedule=replacement.execution.schedule;
  if(!file)return;
  const [manifest,...parts]=readObjects(runtimeAsset(readFileSync(file),build).runtime);
  const {entries}=JSON.parse(Buffer.from(manifest));
  const ids=entries.flatMap((entry,i)=>entry.path===borrow.state.path?[i]:[]);
  assert.equal(ids.length,1);
  const [i]=ids;
  assert.equal(entries[i].kappa,reader.backend);
  assert.equal(kappa(parts[i]),reader.backend);
  assert.equal(createHash('sha256').update(parts[i]).digest('hex'),reader.image);
}
