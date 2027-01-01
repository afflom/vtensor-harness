import {predecessor} from '../settle/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {current} from '../continuous/check-site.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import {verify as previous} from '../acquired/verify.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {verifySample} from '../prices/observe.mjs';
import {compare,costs} from '../dispatch/observe.mjs';
import {lower} from './lower.mjs';
import {history} from './specialize.mjs';
import {linked,physical} from './account.mjs';
import {differences,continuity} from '../strip/account.mjs';
import authority from '../../prism/acquired/equivalence.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function evaluate(dir){
  const measured={generation:read(dir,'generation'),prefill:read(dir,'prefill')};
  const prices=compare(measured);
  const selection={...prices,costs:costs(measured,prices)};
  const binding=read(dir,'binding');
  const {control,candidate}=prices;
  const {units,...projection}=binding;
  assert.match(units,/^blake3:[0-9a-f]{64}$/);
  assert.deepEqual(projection,lower().proof);
  selection.linked=linked(read(dir,'rows'),control,candidate);
  selection.physical=Object.fromEntries(Object.entries(measured).map(([k,rows])=>[k,rows.map(physical)]));
  const basis=read(dir,'basis');
  assert.deepEqual(basis,read('prism/prices','basis'));
  const diagnostic=read(dir,'diagnostic');
  assert.equal(diagnostic.wasmSha256,candidate);
  selection.history=history(diagnostic);
  selection.sensitivity=Object.fromEntries(Object.entries(measured).map(([task,runs])=>[task,
    differences(runs,r=>r.module,control,candidate,{
      wallMs:r=>r.wallMs,inferenceMs:r=>r.elapsedMs,outsideMs:r=>r.wallMs-r.elapsedMs,
      hashMicros:r=>r.hashMicros,transportWaitMicros:r=>r.pins.transportWaitMicros
    })]));
  const sample=read(dir,'lifecycle');
  verifySample(sample);
  selection.continuity=continuity(measured.prefill,sample.runs.prefill);
  assert.equal(sample.wasmSha256,selection.candidate);
  for(const r of Object.values(sample.runs))assert(!Object.hasOwn(r,'pricing'));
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
  return {binding,measured,sample,basis,diagnostic,stream,withdrawal,selection};
}
export async function plan(dir,live=false){
  const {binding,measured,sample,basis,diagnostic,stream,withdrawal,selection}=evaluate(dir);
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
  const release=add('admitted-browser',await previous('prism/acquired'),['tools/acquired/verify.mjs','prism/joins/lifecycle.json']);
  const shape=add('observed-geometry',binding.plan,['prism/obligations/demand.mjs',
    'prism/obligations/observation.mjs','tools/prices/demand.mjs','tools/prices/lower.mjs',
    'pages/route.patch','tools/browser-fold.patch','tools/browser-ranks.patch'],release);
  const numerical=add('exact-realizations',basis,['tools/prices/basis.mjs','tools/check-basis.rs','tools/check-rank-rows.rs',
    'tools/packed-simd.rs','tools/browser-ranks.rs','prism/products/consequence.rs','prism/products/rows.rs'],shape);
  const frontier=add('measured-dominance',binding.plan.frontier,['tools/pareto/frontier.mjs',
    'prism/strip/quotes.json','prism/acquired/tiles.json','prism/acquired/diagnostic.json',
    'prism/acquired/binding.json','prism/strip/rows.json','prism/dispatch/binding.json'],numerical);
  const schedule=add('live-operands',binding,['tools/pareto/lower.mjs','tools/pareto/specialize.mjs',
    'tools/acquired/lower.mjs','tools/prices/check.cpp','pages/activations/src/lib.rs','test/browser-pareto.test.mjs'],frontier);
  const image=add('browser-module',selection.candidate,['tools/pareto/build.sh','tools/interleave/build.sh'],schedule);
  const transfer=add('linked-rows',read(dir,'rows'),['tools/pareto/rows.mjs','tools/pareto/account.mjs',
    'tools/strip/rows.mjs','tools/strip/quotes.mjs','tools/strip/grant.mjs','tools/strip/entries.sh','tools/scaled/rows.mjs'],image);
  const coverage=add('service-observations',diagnostic,['tools/acquired/diagnostic.mjs','tools/acquired/observe.mjs'],image);
  const lifecycle=add('continuations',sample,['tools/prices/suite.mjs','tools/prices/observe.mjs',
    'tools/ready/suite.mjs','tools/interleave/suite.mjs'],image);
  const delivery=add('delivery',{stream,withdrawal},['tools/ready/stream.mjs','tools/interleave/withdraw.mjs'],lifecycle);
  const timed=add('counterbalanced-execution',measured,['tools/scaled/trial.mjs','tools/interleave/trial.mjs',
    'tools/probe-browser.mjs','tools/dispatch/trial.mjs','tools/strip/measure.sh'],image);
  const verdict=add('critical-path',selection,['tools/strip/account.mjs','tools/joins/promote.mjs','tools/dispatch/observe.mjs','tools/prices/observe.mjs'],coverage,delivery,timed,transfer);
  add('selected-pages',site,['tools/pareto/verify.mjs','tools/pareto/qualify.sh','test/browser-pareto-receipt.test.mjs'],verdict);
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
