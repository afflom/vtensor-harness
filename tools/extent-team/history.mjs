// Archive the historical delivery harness separately from the current tests.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import archive from '../../prism/extent-team/predecessor.json' with {type:'json'};
export function predecessor(path){
  if(!Object.hasOwn(archive,path))return identity(readFileSync(path,'utf8'));
  const {blob,address}=archive[path];
  assert.match(blob,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  const bytes=execFileSync('git',['cat-file','blob',blob],{encoding:'utf8'});
  assert.equal(identity(bytes),address);
  return address;
}
