// Bind support counts to the exact candidate while keeping instrumentation
// out of both timed arms and the performance decision.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {verify} from './verify.mjs';
import {names,summarize} from './meter.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {tasks} from '../proof-owner/protocol.mjs';
const {graph,read,sources}=await import('../headers/verify.mjs');
const {audit}=await import('../proof-owner/verify.mjs');

export async function evidence(dir,action){
  const decision=await verify(dir);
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
  const code=sources(['tools/occupied/meter.mjs','tools/occupied/probe.mjs','tools/occupied/diagnose.sh',
    'tools/occupied/evidence.mjs','test/browser-occupied-meter.test.mjs']);
  const demand={};
  const plan=[['timed',[],decision],['meter',['timed'],{code,sample,meter}]];
  for(const task of tasks){
    const row=read(dir,'observed-'+task);
    const work=audit(row,'candidate',task,sample);
    demand[task]=summarize(row.support,layout);
    plan.push([task,['meter'],{row,work,observed:demand[task]}]);
  }
  const binding=graph(plan);
  if(action==='issue'){
    const file=join(dir,'exposure.json');
    assert(!existsSync(file));
    writeRecord(file,await issue(binding));
    writeRecord(join(dir,'demand.json'),demand);
  }
  assert.deepEqual(read(dir,'demand'),demand);
  return check(binding,read(dir,'exposure'));
}
if(import.meta.main)console.log(await evidence(...process.argv.slice(2)));
