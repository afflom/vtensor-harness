// Verify the source, mathematical contract and measured binary at each
// transition. Historical clients can be reconstructed without a runtime mode.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {writeRecord} from '../qualify-flows.mjs';
import {verify} from './verify.mjs';

export function materialize(tree, layers){
  const run=(args,cwd)=>execFileSync(process.execPath,args,{cwd,stdio:'inherit'});
  run(['tools/workspace/materialize.mjs',tree]);
  for(const {evidence,prepare} of layers){
    verify(evidence);
    const read=name=>JSON.parse(readFileSync(join(evidence,name+'.json')));
    const {validation}=read('emission');
    const admitted=JSON.parse(readFileSync(join(tree,'prism/harness-model.json')));
    assert.equal(validation.prismModel.facets.desiredState.execution.schedule.previousProvider,
      admitted.facets.desiredState.runtime.native.providerSha256);
    run([prepare],tree);
    for(const file of ['emission.json','flow.json'])
      copyFileSync(join(evidence,file),join(tree,'prism',file));
    writeRecord(join(tree,'prism/harness-model.json'),validation.prismModel);
    const {modelKappa,checkpointKappa,patchKappa,weights}=read('result').build;
    run(['--input-type=module','-e',`
      import assert from 'node:assert/strict';
      import {modelKappa,checkpointKappa} from './src/prism/admission.mjs';
      import {patchSet} from './tools/release-contract.mjs';
      import {product} from './src/prism/qwen.mjs';
      assert.deepEqual([modelKappa,checkpointKappa,patchSet(),product.root],process.argv.slice(1));
    `,modelKappa,checkpointKappa,patchKappa,weights],tree);
  }
  run(['tools/workspace/check.mjs'],tree);
}
export const words={evidence:'prism/word-views',prepare:'tools/words/prepare.mjs'};
if(import.meta.main)materialize(resolve(process.argv[2]),[words]);
