import {predecessor} from '../settle/history.mjs';
import {extent} from './grant.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {current} from '../continuous/check-site.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import {verify as previous} from '../leaf-join/verify.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {verifySample} from '../prices/observe.mjs';
import {compare,costs} from '../dispatch/observe.mjs';
import {witnesses} from '../prices/demand.mjs';
import {account,differences,quotes,continuity} from './account.mjs';
import authority from '../../prism/leaf-join/equivalence.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function evaluate(dir){
  const measured={generation:read(dir,'generation'),prefill:read(dir,'prefill')};
  const prices=compare(measured);
  const selection={...prices,costs:costs(measured,prices)};
  const binding=read(dir,'binding');
  const rows=read(dir,'rows'),instructions=read(dir,'instructions');
  const {control,candidate,scores,times}=account(binding,rows,instructions);
  assert.equal(control,selection.control);
  assert.equal(candidate,selection.candidate);
  selection.linked={scores,times};
  const diagnostic=read(dir,'quotes');
  for(const p of diagnostic.providers)assert.equal(p.grantBytes,extent);
  selection.quotes=quotes(rows,diagnostic,witnesses().programs);
  selection.sensitivity=Object.fromEntries(Object.entries(measured).map(([task,runs])=>[task,
    differences(runs,r=>r.module,control,candidate,{
      wallMs:r=>r.wallMs,inferenceMs:r=>r.elapsedMs,outsideMs:r=>r.wallMs-r.elapsedMs,
      hashMicros:r=>r.hashMicros,transportWaitMicros:r=>r.pins.transportWaitMicros
    })]));
  const sample=read(dir,'lifecycle');
  verifySample(sample);
  selection.continuity=continuity(measured.prefill,sample.runs.prefill);
  assert.equal(sample.wasmSha256,selection.candidate);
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
  return {binding,measured,sample,rows,instructions,stream,withdrawal,selection};
}
export async function plan(dir,live=false){
  const {binding,measured,sample,rows,instructions,stream,withdrawal,selection}=evaluate(dir);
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
  const release=add('admitted-browser',await previous('prism/leaf-join'),['tools/leaf-join/verify.mjs','prism/joins/lifecycle.json']);
  const shape=add('finite-contraction',binding.graph,['tools/packed-simd.rs','prism/obligations/demand.mjs',
    'prism/obligations/finite.mjs','tools/scaled/lower.mjs'],release);
  const schedule=add('ordered-group-views',binding,['tools/strip/lower.mjs','test/browser-strip.test.mjs'],shape);
  const image=add('browser-module',selection.candidate,['tools/strip/build.sh','tools/interleave/build.sh'],schedule);
  const physical=add('linked-instructions',instructions,['tools/strip/inspect.sh','tools/scaled/inspect.sh'],image);
  const coverage=add('ordered-results',{rows,quotes:read(dir,'quotes')},['tools/strip/rows.mjs','tools/scaled/rows.mjs',
    'tools/strip/account.mjs','prism/scaled/rows.json','tools/strip/quotes.mjs','tools/strip/entries.sh','tools/strip/grant.mjs',
    'tools/prices/demand.mjs','pages/route.patch','prism/qwen.json','prism/experts.json'],physical);
  const lifecycle=add('continuations',sample,['tools/prices/suite.mjs','tools/prices/observe.mjs',
    'tools/ready/suite.mjs','tools/interleave/suite.mjs'],image);
  const delivery=add('delivery',{stream,withdrawal},['tools/ready/stream.mjs','tools/interleave/withdraw.mjs'],lifecycle);
  const timed=add('counterbalanced-execution',measured,['tools/scaled/trial.mjs','tools/interleave/trial.mjs',
    'tools/probe-browser.mjs','tools/dispatch/trial.mjs','tools/strip/measure.sh'],image);
  const verdict=add('critical-path',selection,['tools/joins/promote.mjs','tools/dispatch/observe.mjs','tools/prices/observe.mjs'],coverage,delivery,timed);
  add('selected-pages',site,['tools/strip/verify.mjs','tools/strip/qualify.sh','test/browser-strip-receipt.test.mjs'],verdict);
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
