// Preserve each changed predecessor input exactly, without treating a
// historical assertion about Pages as an assertion about today's site.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
export function predecessor(file){
  const records=JSON.parse(readFileSync('prism/segments/predecessor.json'));
  if(!Object.hasOwn(records,file))return identity(readFileSync(file,'utf8'));
  const {blob,address}=records[file];
  assert.match(blob,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  assert.equal(identity(git('cat-file','blob',blob)),address);
  return address;
}
if(import.meta.main){
  const [, ,revision,...files]=process.argv;
  const result={};
  for(const file of files){
    const blob=git('rev-parse','--verify','--end-of-options',revision+':'+file).trim();
    result[file]={blob,address:identity(git('cat-file','blob',blob))};
  }
  console.log(JSON.stringify(result,null,2));
}
