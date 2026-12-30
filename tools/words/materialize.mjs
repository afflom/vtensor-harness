// Rebuild the native sources and matching client from the measured inputs.
import {execFileSync} from 'node:child_process';
import {copyFileSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {writeRecord} from '../qualify-flows.mjs';
import {verify} from './verify.mjs';
const evidence='prism/word-views';
const tree=resolve(process.argv[2]);
verify(evidence);
execFileSync(process.execPath,['tools/workspace/materialize.mjs',tree],{stdio:'inherit'});
const run=args=>execFileSync(process.execPath,args,{cwd:tree,stdio:'inherit'});
run(['tools/words/prepare.mjs']);
for(const file of ['emission.json','flow.json'])
  copyFileSync(join(evidence,file),join(tree,'prism',file));
const {validation}=JSON.parse(readFileSync(join(evidence,'emission.json')));
writeRecord(join(tree,'prism/harness-model.json'),validation.prismModel);
run(['--input-type=module','-e',`
  import assert from 'node:assert/strict';
  import {modelKappa,checkpointKappa} from './src/prism/admission.mjs';
  import {patchSet} from './tools/release-contract.mjs';
  import {product} from './src/prism/qwen.mjs';
  import data from './prism/word-views/result.json' with {type:'json'};
  assert.equal(modelKappa,data.build.modelKappa);
  assert.equal(checkpointKappa,data.build.checkpointKappa);
  assert.equal(patchSet(),data.build.patchKappa);
  assert.equal(product.root,data.build.weights);
`]);
run(['tools/workspace/check.mjs']);
