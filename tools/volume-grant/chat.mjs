// A placement can reduce launch latency while still losing on subsequent
// work. Price both intervals and require the independent numerical checks.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {verify} from './verify.mjs';
import {verifyHeld} from './held.mjs';
const {graph,read,sources}=await import('../headers/verify.mjs');
const {block,price}=await import('../occupancy/verify.mjs');

const files=['tools/volume-grant/chat.mjs','tools/volume-grant/chat.sh','tools/volume-grant/held.mjs',
  'tools/occupancy/run.sh','tools/occupancy/verify.mjs','tools/occupancy/measure.py',
  'tools/headers/trial.mjs','tools/headers/verify.mjs','tools/package-source/chat.mjs',
  'tools/column-domain/resolve.mjs','tools/shell/compile.mjs'];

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
  const owner=read(dir,'owner');
  const eligible=read(dir,'decision').eligible;
  const held=verifyHeld(read(dir,'held'),owner);
  const shell=read(dir,'candidate');
  const original=read('prism/shell','compiled');
  if(action==='commit')assert(!existsSync(join(dir,'first-0.json')));
  const protocol=await seal(dir,'chat-protocol',graph([
    ['qualification',[],{record,owner,code:sources(files)}],
    ['lifetime',['qualification'],held],
    ['browser',['lifetime'],{original,shell,eligible}]
  ]),action==='commit');
  if(action==='commit'||action==='check')return protocol;
  const first=block(dir,'first'),reverse=block(dir,'reverse');
  const assessment=price(first,reverse);
  const selected=eligible&&assessment.gate.eligible?shell.address:original.address;
  const result={workerEligible:eligible,assessment,selected};
  const receipt=await seal(dir,'browser',graph([
    ['protocol',[],protocol],['first',['protocol'],first],['reverse',['protocol'],reverse],
    ['release',['first','reverse'],result]
  ]),action==='issue');
  if(action==='issue')writeRecord(join(dir,'release.json'),result);
  assert.deepEqual(read(dir,'release'),result);
  return receipt;
}
if(import.meta.main)console.log(await chat(...process.argv.slice(2)));
