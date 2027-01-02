// A worker win grants a browser trial, never permission to replace Pages.
// Retain the released full-application endpoints and paired omission checks.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
const {decide,graph,read,rows,sources}=await import('../headers/verify.mjs');
import {verify} from './verify.mjs';

const files=['tools/image-grant/chat.mjs','tools/image-grant/chat.sh','tools/headers/site.sh',
  'tools/headers/trial.mjs','tools/headers/verify.mjs','tools/package-source/chat.mjs',
  'tools/column-domain/resolve.mjs','tools/shell/compile.mjs','tools/image/check-bundle.mjs',
  'test/browser-bundle.test.mjs'];

async function seal(dir,name,plan,submit){
  const file=join(dir,name+'.json');
  if(submit){
    assert(!existsSync(file));
    writeRecord(file,await issue(plan));
  }
  return check(plan,read(dir,name));
}
export async function chat(dir,action){
  const record=await verify(dir);
  const worker=read(dir,'owner').worker;
  assert.deepEqual(read(dir,'decision').selected,worker);
  const shell=read(dir,'candidate');
  const delivery=read(dir,'delivery');
  const {application,...recovered}=read('prism/offline','bundle');
  const {key,program,...verified}=delivery;
  for(const value of [key,program])assert.match(value,/^blake3:[0-9a-f]{64}$/);
  assert.deepEqual(verified,{application,...recovered});
  if(action==='commit')assert(!existsSync(join(dir,'first-0.json')));
  const protocol=await seal(dir,'chat-protocol',graph([
    ['qualification',[],{record,worker,code:sources(files)}],
    ['package',[],delivery],
    ['browser',['qualification','package'],shell]
  ]),action==='commit');
  if(action==='commit'||action==='check')return protocol;
  const first=rows(dir,'first'),reverse=rows(dir,'reverse');
  const price=decide(first,reverse);
  const selected=price.gate.eligible?shell.address:application;
  const result={price,selected};
  const receipt=await seal(dir,'browser',graph([
    ['protocol',[],protocol],
    ['first',['protocol'],first],['reverse',['protocol'],reverse],
    ['release',['first','reverse'],result]
  ]),action==='issue');
  if(action==='issue')writeRecord(join(dir,'release.json'),result);
  assert.deepEqual(read(dir,'release'),result);
  return receipt;
}
if(import.meta.main)console.log(await chat(...process.argv.slice(2)));
