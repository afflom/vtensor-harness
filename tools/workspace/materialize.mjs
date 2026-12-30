// Reconstruct the measured native application mechanically from the sealed
// distribution. Restore only evidence issued for the resulting application.
import './stage.mjs';
import assert from 'node:assert/strict';
import {copyFileSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {replay} from './verify.mjs';

const dir='prism/workspace-demand/active';
const destination=resolve(process.argv[2]);
const read=path=>JSON.parse(readFileSync(path));
const {build}=read(join(dir,'result.json'));
const model=read(join(destination,'prism/harness-model.json'));
assert(replay(dir).underPressure);
assert.equal(model.modelKappa,build.modelKappa);
assert.equal(model.facets.desiredState.runtime.patchKappa,build.patchKappa);
for(const name of ['emission.json','flow.json'])
  copyFileSync(join(dir,name),join(destination,'prism',name));
function run(args){
  execFileSync(process.execPath,args,{cwd:destination,stdio:'inherit'});
}
run(['--input-type=module','-e',`
  import assert from 'node:assert/strict';
  import {checkpointKappa} from './src/prism/admission.mjs';
  import {patchSet} from './tools/release-contract.mjs';
  import {product} from './src/prism/qwen.mjs';
  const [checkpoint,patch,weights]=process.argv.slice(1);
  assert.equal(checkpointKappa,checkpoint);
  assert.equal(patchSet(),patch);
  assert.equal(product.root,weights);
`,build.checkpointKappa,build.patchKappa,build.weights]);
run(['tools/workspace/check.mjs']);
execFileSync('python3',['-IB','tools/workspace/check-update.py'],{cwd:destination,stdio:'pipe'});
