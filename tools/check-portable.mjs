// Compile the exact row program for all targets in the admitted model.
// No board or browser execution is inferred from a successful cross-build.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile } from 'node:fs/promises';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import { patchSet } from './release-contract.mjs';
import assert from 'node:assert/strict';

const {runtime,execution:{rowProgram}} = graph.facets.desiredState;
assert.equal(patchSet(),runtime.patchKappa);
assert.equal(kappa(await readFile('prism/products/rows.rs')),rowProgram.program);
const out = '.local/products';
await mkdir(out,{recursive:true});
for (const target of rowProgram.targets) {
  await promisify(execFile)('rustc',[
    '--edition=2021', '--target',target,'-O','--crate-name','prism_products',
    '--crate-type=rlib','--emit=obj,link','prism/products/lib.rs',
    '--out-dir',out,'-C','extra-filename=-'+target,
  ]);
  const artifact = out+'/libprism_products-'+target+'.rlib';
  console.log(target,artifact,kappa(await readFile(artifact)));
}
