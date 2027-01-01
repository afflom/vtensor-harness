import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {lower as parent} from '../pins/site.mjs';
import {validate} from './catalog.mjs';
import {team} from './team.mjs';
import {spawn} from '../pins/lanes.mjs';
import reference from '../../prism/interleave/lifecycle.json' with {type:'json'};
import catalog from '../../prism/extent-team/catalog.json' with {type:'json'};

export async function lower(){
  const {compiled,...binding}=await parent();
  assert.deepEqual(binding,reference.binding);
  assert.equal(binding.segments,catalog.parent);
  const jobs=validate(catalog);
  const src=compiled.startup;
  const change=(text,pattern,replacement)=>{
    const matches=[...text.matchAll(pattern)];
    assert.equal(matches.length,1);
    return text.replace(pattern,()=>replacement);
  };
  // Keep the original verifier, host admission, snapshot authority and
  // paging receipt. Only the independent verification domain changes.
  const start=change(src,/var definitions = .*?;\nfunction attest\([\s\S]*?\nvar pool;/g,
    'var definitions = '+JSON.stringify(jobs)+';\nvar pool;');
  compiled.startup=change(start,/blobs.length !== definitions.length\)[\s\S]*?const receipts = await resolveExtents\([^\n]+;/g,
    `blobs.length !== qwen_default.shards.length) throw Error("Unbound operand dictionary");
  for(const [i,blob] of blobs.entries()){
    if(!(blob instanceof Blob)||blob.size!==qwen_default.shards[i].bytes)throw Error("Wrong checkpoint extent");
  }
  pool??=(${team})(definitions, workers(navigator.hardwareConcurrency), evidencePool, resolveExtents,
    ()=>(${spawn})(extent_verifier_default));
  const receipts=await pool(blobs,signal);`);
  const modules={...binding.modules,startup:identity(compiled.startup)};
  return {compiled,...binding,modules,fixedProof:catalog.key};
}
if(import.meta.main){
  const root=resolve(process.argv[2]);
  const {compiled,...binding}=await lower();
  const path=join(root,'pins.json'),old=JSON.parse(readFileSync(path));
  assert.deepEqual(old.binding,reference.binding);
  assert.deepEqual(old.proof,reference.worker);
  for(const tree of ['overlay','.build/ui/apps/chat']){
    const file=join(root,'examples/main',tree,'src/lib/wllama/startup.mjs');
    assert.equal(identity(readFileSync(file,'utf8')),old.binding.modules.startup);
    writeFileSync(file+'.next',compiled.startup,{flag:'wx'});
    renameSync(file+'.next',file);
  }
  writeFileSync(path,JSON.stringify({...old,binding}));
}
