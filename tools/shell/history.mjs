import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import predecessor from '../../prism/shell/predecessor.json' with {type:'json'};
import previous from '../../prism/package-source/site.json' with {type:'json'};
export const previousAssets=predecessor.assets;
for(const [path,hash] of Object.entries(previous))assert.equal(previousAssets[path],hash);

export function source(path){
  if(!Object.hasOwn(predecessor.edges,path))return identity(readFileSync(path,'utf8'));
  const {blob,address}=predecessor.edges[path];
  assert.match(blob,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  const value=execFileSync('git',['cat-file','blob',blob],{encoding:'utf8'});
  assert.equal(identity(value),address);
  return address;
}
