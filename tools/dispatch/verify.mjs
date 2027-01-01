import {predecessor} from '../settle/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {current} from '../continuous/check-site.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import {verify as previous} from '../arrival/verify.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {verifySample} from '../prices/observe.mjs';
import {compare,history,costs} from './observe.mjs';
import {domain,names,project} from './lower.mjs';
import authority from '../../prism/arrival/equivalence.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function evaluate(dir){
  const measured={generation:read(dir,'generation'),prefill:read(dir,'prefill')};
  const prices=compare(measured);
  const selection={...prices,costs:costs(measured,prices)};
  const binding=read(dir,'binding');
  assert.deepEqual(binding.names,names);
  assert.deepEqual(binding.domain,domain(binding.input));
  assert.equal(identity(project(binding.input)),binding.code);
  assert.notEqual(binding.original,binding.target);
  const sample=read(dir,'lifecycle'),audit=read(dir,'diagnostic');
  const occupancy=history(audit);
  verifySample(sample);
  for(const p of [audit,sample])assert.equal(p.wasmSha256,selection.candidate);
  for(const r of Object.values(sample.runs))assert(!Object.hasOwn(r,'dispatch'));
  const stream=read(dir,'stream'),withdrawal=read(dir,'withdraw');
  for(const item of [stream,withdrawal]){
    assert.deepEqual(item.worker,sample.worker);
    assert.equal(item.wasmSha256,selection.candidate);
  }
  const reference=read('prism/joins','stream');
  for(const field of ['text','usage','request'])assert.deepEqual(stream[field],reference[field]);
  assert(stream.firstMs>0&&stream.totalMs>=stream.firstMs&&stream.usage.cached===0);
  assert.equal(withdrawal.aborted,true);
  assert.equal(withdrawal.queued,'AbortError');
  assert.equal(withdrawal.outcome,'cancelled');
  assert.deepEqual(withdrawal.scores,sample.runs.cold.scores);
  assert.deepEqual(withdrawal.usage,sample.runs.cold.usage);
  for(const pins of [withdrawal.withdrawn,withdrawal.survivor]){
    verifyPins(pins);
    assert(pins.operandPins>0);
  }
  return {binding,measured,sample,audit,occupancy,stream,withdrawal,selection};
}
export async function plan(dir,live=false){
  const {binding,measured,sample,audit,occupancy,stream,withdrawal,selection}=evaluate(dir);
  const site=read(dir,'site');
  assert.deepEqual(Object.entries(site).filter(([path])=>path.endsWith('.wasm')).map(([,hash])=>hash),[selection.selected]);
  if(!selection.promote)assert.deepEqual(site,read('prism/joins','site'));
  if(live){
    assert.deepEqual(site,current());
    assert.equal(publishedWorker(),sample.worker.workerSha256);
    assert.deepEqual(sample.worker,read('prism','worker'));
  }
  const steps=[];
  function add(id,value,files,...requires){
    const inputs=files.map(path=>[path,predecessor(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const release=add('admitted-browser',await previous('prism/arrival'),['tools/arrival/verify.mjs','prism/joins/lifecycle.json']);
  const shape=add('ordered-row-domain',binding.input,['tools/dispatch/lower.mjs','tools/browser-ranks.patch'],release);
  const placement=add('published-views',sample.binding,['tools/joins/lower.mjs','src/prism/route-frontier.mjs'],release);
  const schedule=add('descriptor-claims',binding,['tools/dispatch/check.c','test/browser-dispatch.test.mjs'],shape,placement);
  const image=add('browser-module',selection.candidate,['tools/dispatch/build.sh','tools/interleave/build.sh'],schedule);
  const coverage=add('reader-joins',{audit,occupancy},['tools/dispatch/diagnostic.mjs','tools/dispatch/observe.mjs'],image);
  const lifecycle=add('continuations',sample,['tools/prices/suite.mjs','tools/prices/observe.mjs',
    'tools/ready/suite.mjs','tools/interleave/suite.mjs'],image);
  const delivery=add('delivery',{stream,withdrawal},['tools/ready/stream.mjs','tools/interleave/withdraw.mjs'],lifecycle);
  const timed=add('counterbalanced-execution',measured,['tools/scaled/trial.mjs','tools/interleave/trial.mjs',
    'tools/probe-browser.mjs','tools/dispatch/trial.mjs','tools/dispatch/measure.sh'],image);
  const verdict=add('critical-path',selection,['tools/joins/promote.mjs'],coverage,delivery,timed);
  add('selected-pages',site,['tools/dispatch/verify.mjs','tools/dispatch/qualify.sh','test/browser-dispatch-receipt.test.mjs'],verdict);
  return {graph:{action:'create',initialCredits:authority.checkpoint.credits,steps},selection};
}
export async function verify(dir,live=false){
  const {graph,selection}=await plan(dir,live);
  assert.deepEqual(read(dir,'selection'),selection);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='select'){
    const {selection}=evaluate(dir);
    console.log(JSON.stringify(selection,null,2));
    if(!selection.promote)process.exitCode=1;
  }else if(action==='issue'){
    writeRecord(join(dir,'site.json'),current());
    const {graph,selection}=await plan(dir,true);
    const receipt=await issue(graph);
    console.log(check(graph,receipt));
    writeRecord(join(dir,'selection.json'),selection);
    writeRecord(join(dir,'equivalence.json'),receipt);
  }else console.log(await verify(dir,true));
}
