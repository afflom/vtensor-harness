// Compile the exact row program for all targets in the admitted model.
// No board or browser execution is inferred from a successful cross-build.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import { patchSet } from './release-contract.mjs';
import assert from 'node:assert/strict';

const {runtime,execution:{rowProgram}} = graph.facets.desiredState;
assert.equal(patchSet(),runtime.patchKappa);
assert.equal(kappa(await readFile('prism/products/rows.rs')),rowProgram.program);
assert.equal(kappa(await readFile('prism/products/ops.rs')),rowProgram.operations);
assert.equal(kappa(await readFile('prism/products/exponential.rs')),rowProgram.exponential);
const out = '.local/products';
await mkdir(out,{recursive:true});
// Assemble the same no_std eligibility extension as the worker build.
// Keep the versioned admission program used by earlier measurements intact.
await copyFile('prism/products/eligibility.rs',out+'/eligibility.rs');
await writeFile(out+'/admission.rs', (await readFile('prism/products/admission.rs','utf8'))+
  '\n#[path="eligibility.rs"]\nmod eligibility;\n');
await copyFile('prism/products/ordered.rs',out+'/ordered.rs');
await writeFile(out+'/check-admission.rs',(await readFile('tools/check-admission.rs','utf8'))
  .replaceAll('../prism/products/',''));
// The benchmarked row program remains immutable. Stage the signed
// gather and exposure rule in the portable provider built for this check.
for (const file of ['rows.rs','grid.bin','consequence.rs','symbols.rs','packed.rs','packed-fold.rs','exposure.rs'])
  await copyFile('prism/products/'+file,out+'/'+file);
await writeFile(out+'/disclosed.rs',(await readFile('prism/products/disclosed.rs','utf8'))+
  '\npub mod packed;\n#[path="packed-fold.rs"] pub mod packed_fold;\npub mod exposure;\n');
for (const target of rowProgram.targets) {
  await promisify(execFile)('rustc',[
    '--edition=2021', '--target',target,'-O','--crate-name','prism_products',
    '--crate-type=rlib','--emit=obj,link','prism/products/lib.rs',
    '--out-dir',out,'-C','extra-filename=-'+target,
  ]);
  await promisify(execFile)('rustc',[
    '--edition=2021','--target',target,'-O','--crate-type=rlib',
    ...(target.startsWith('wasm32-')?['-C','target-feature=+simd128']:[]),
    out+'/disclosed.rs','-o',out+'/libdisclosed-'+target+'.rlib'
  ]);
  await promisify(execFile)('rustc',[
    '--edition=2021','-O','--target',target,'--crate-type=rlib','--crate-name','check_admission',
    '--extern','disclosed='+out+'/libdisclosed-'+target+'.rlib',
    out+'/check-admission.rs','-o',out+'/libcheck_admission-'+target+'.rlib',
  ]);
  const artifact = out+'/libprism_products-'+target+'.rlib';
  console.log(target,artifact,kappa(await readFile(artifact)));
}

// Test the exact activation wire through the portable driver on this host.
const { availableParallelism } = await import('node:os');
const { nativeHost } = await import('../src/prism/provider.mjs');
const host = nativeHost(availableParallelism());
const {stdout:triple}=await promisify(execFile)('rustc',['-vV']);
const local=triple.match(/^host: (.+)$/m)[1];
await promisify(execFile)('rustc',['--edition=2021','-O','--extern',
  'disclosed='+out+'/libdisclosed-'+local+'.rlib',
  '--extern','check_admission='+out+'/libcheck_admission-'+local+'.rlib','tools/check-disclosed.rs','-o',out+'/check-disclosed']);
const nativeWords=(await promisify(execFile)(out+'/check-disclosed')).stdout.trim().split(/\s+/).map(Number);
assert.ok(nativeWords.length>0);
const wasmTarget=rowProgram.targets.find(t=>t.startsWith('wasm32-'));
await promisify(execFile)('rustc',['--edition=2021','-O','--target',wasmTarget,
  '-C','target-feature=+simd128','--crate-type=cdylib','--extern',
  'disclosed='+out+'/libdisclosed-'+wasmTarget+'.rlib',
  '--extern','check_admission='+out+'/libcheck_admission-'+wasmTarget+'.rlib','tools/check-disclosed.rs','-o',out+'/check-disclosed.wasm']);
const {instance:{exports:route}}=await WebAssembly.instantiate(await readFile(out+'/check-disclosed.wasm'));
assert.deepEqual(Array.from({length:route.length()},(_,i)=>route.word(i)>>>0),nativeWords);
console.log('Matched',nativeWords.length,'native and Wasm route words with mixed grids, reordered legs, repeated activations and capacity decisions');
const library = out+'/libprism_products.rlib';
const run = promisify(execFile);
await run('rustc',['--edition=2021','-O','--crate-name','prism_products','--crate-type=rlib',
  'prism/products/lib.rs','-o',library]);
await run('rustc',['--edition=2021','-O','--extern','prism_products='+library,'tools/check-host.rs','-o',out+'/check-host']);
const {stdout} = await run(out+'/check-host',[host.modelKappa,host.weights,host.surface,
  String(host.available),String(host.workers),host.providerKappa]);
console.log(stdout.trim());
await run('rustc',['--edition=2021','-O','tools/check-basis.rs','-o',out+'/check-basis']);
console.log((await run(out+'/check-basis')).stdout.trim());
