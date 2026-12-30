// Materialize the next service tree independently of the measured release.
// Never edit a release witness in place or assign it to the new model.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync,mkdirSync,readFileSync,symlinkSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {patchSet} from '../release-contract.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import previous from '../../prism/harness-model.json' with {type:'json'};

const dest=resolve(process.argv[2]);
assert.equal(patchSet(),previous.facets.desiredState.runtime.patchKappa);
mkdirSync(dest);
const path=name=>join(dest,name);
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
for(const name of files){
  mkdirSync(dirname(path(name)),{recursive:true});
  copyFileSync(name,path(name));
}
symlinkSync(resolve('node_modules'),path('node_modules'),'dir');
function read(name){return readFileSync(path(name),'utf8');}
function change(name,from,to){
  const original=read(name);
  assert.equal(original.split(from).length,2,name);
  writeFileSync(path(name),original.replace(from,to));
}
copyFileSync(path('tools/check-fulfillment.mjs'),path('tools/cold.mjs'));
for(const delta of ['native/workspace/launcher.diff','native/workspace/update.diff','tools/workspace/cold.diff','tools/workspace/teams.diff'])
  execFileSync('patch',['--batch','--fuzz=0','-p1','-i',delta],{cwd:dest});
const header=read('native/workspace/lease.hpp').trimEnd().split('\n');
const added=['--- /dev/null','+++ b/llama.cpp/src/prism-lease.hpp','@@ -0,0 +1,'+header.length+' @@',
  ...header.map(l=>'+'+l),''].join('\n');
writeFileSync(path('native/workspace.patch'),added+read('native/workspace/demand.diff'));
const prior='patch --batch --fuzz=0 -d "$root" -p1 < native/extent.patch';
change('native/host.sh',prior,prior+'\n'+prior.replace('extent.patch','workspace.patch'));
change('tools/release-contract.mjs',"'src/host/projections.mjs'","'src/host/workspace.mjs','src/host/projections.mjs'");
const manifest='decoder/distribution.json';
const release=JSON.parse(read(manifest));
release.paths.push('native/workspace.patch','src/host/workspace.mjs');
writeRecord(path(manifest),release);
const {modelKappa,...model}=structuredClone(previous);
const desired=model.facets.desiredState;
const parts=model.version.split('.');
assert.equal(parts.length,3);
model.version=desired.version=[...parts.slice(0,-1),Number(parts.at(-1))+1].join('.');
for(const name of ['prism.toml','package.json','package-lock.json']){
  writeFileSync(path(name),read(name).replaceAll('"'+previous.version+'"','"'+model.version+'"'));
}
desired.execution.context.kvAllocation.workspace+=' Each native worker reports its minimum and current graph extent in physical pages. Join before replacing scratch. Subtract only outstanding physical demand across all workers, including partially resident startup and swapped backing. Sample host headroom after worker ownership, protect each first graph minimum, and reconsider queued consumers when grants shrink. Preserve independently owned sequence state and discharge extra scratch at idle.';
desired.runtime.patchKappa=execFileSync(process.execPath,['--input-type=module','-e',
  "import {patchSet} from './tools/release-contract.mjs';console.log(patchSet())"],{cwd:dest,encoding:'utf8'}).trim();
writeRecord(path('prism/harness-model.json'),{...model,modelKappa:identity(model)});
console.log(JSON.stringify({modelKappa:identity(model),patchKappa:desired.runtime.patchKappa,version:model.version}));
