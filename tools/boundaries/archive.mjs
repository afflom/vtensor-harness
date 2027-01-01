// The first factor release sealed its live-site test and verifier as
// production inputs. Recover those exact sources for the old receipt.
// This host release binds the current sources in its own independent step.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
export function historicalSource(file){
  const recorded=JSON.parse(readFileSync('prism/boundaries/sources.json'));
  const {blob,address}=recorded[file];
  assert.match(blob,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  const source=execFileSync('git',['cat-file','blob',blob],{encoding:'utf8'});
  assert.equal(identity(source),address);
  return address;
}
if(import.meta.main){
  const paths=['tools/factors/verify.mjs','test/factors.test.mjs'];
  const records={};
  for(const file of paths){
    const blob=execFileSync('git',['rev-parse',process.argv[2]+':'+file],{encoding:'utf8'}).trim();
    const source=execFileSync('git',['cat-file','blob',blob],{encoding:'utf8'});
    records[file]={blob,address:identity(source)};
  }
  console.log(JSON.stringify(records,null,2));
}
