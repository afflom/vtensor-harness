import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {verify} from './verify.mjs';
import {names,charge} from './meter.mjs';
import {graph,read,sources} from '../headers/verify.mjs';
import {seal,tasks} from '../graph-cost/protocol.mjs';
import {writeRecord} from '../qualify-flows.mjs';
const {audit}=await import('../proof-owner/verify.mjs');
const {evidence:previous}=await import('../occupied/evidence.mjs');

export async function evidence(dir,mode='check',platform){
  const decision=await verify(dir,'check',platform);
  const reference=await previous('prism/occupied');
  const baseline=read('prism/occupied','demand');
  const owner=read(dir,'owner'),sample=read(dir,'diagnostic'),meter=read(dir,'meter');
  const {layout,key,result}=read(dir,'program');
  assert.deepEqual(sample,{...owner,wasm:sample.wasm});
  assert.match(sample.wasm,/^[0-9a-f]{64}$/);
  assert(![owner.base,owner.wasm].includes(sample.wasm));
  assert.deepEqual(meter.names,names);
  assert.equal(meter.input,result);
  assert.equal(meter.support,key);
  assert.match(meter.recipe,/^blake3:[0-9a-f]{64}$/);
  assert.match(meter.output,/^[0-9a-f]{64}$/);
  assert.notEqual(meter.output,meter.input);
  const code=sources(['tools/occupied/probe.mjs','tools/occupied/diagnose.sh','tools/occupied/evidence.mjs',
    'tools/radix-support/meter.mjs','tools/radix-support/probe.mjs','tools/radix-support/diagnose.sh',
    'tools/radix-support/evidence.mjs','test/browser-radix-meter.test.mjs']);
  const demand={};
  const plan=[['timed',[],decision],['observed',['timed'],{reference,code,sample,meter}]];
  for(const task of tasks){
    const row=read(dir,'observed-'+task);
    const work=audit(row,'candidate',task,sample);
    demand[task]=charge(row.support,baseline[task],layout);
    plan.push([task,['observed'],{row,work,observed:demand[task]}]);
  }
  const file=join(dir,'demand.json');
  if(mode==='issue')assert(!existsSync(file));
  const receipt=await seal(dir,'exposure',graph(plan),mode==='issue');
  if(mode==='issue')writeRecord(file,demand);
  assert.deepEqual(read(dir,'demand'),demand);
  return {receipt,decision,demand};
}
if(import.meta.main)console.log(await evidence(...process.argv.slice(2)));
