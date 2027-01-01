import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {current} from '../continuous/check-site.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import {verify as previous} from '../scaled/verify.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {compare,verifySample,history} from './observe.mjs';
import {program} from './basis.mjs';
import {lower} from './lower.mjs';
import authority from '../../prism/scaled/equivalence.json' with {type:'json'};
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function decision(dir){
  const runs=prefix=>Object.fromEntries(['generation','prefill'].map(k=>[k,read(dir,prefix+k)]));
  const pilot=runs('pilot-'),measured=runs('');
  const screening=compare(pilot),selection=compare(measured);
  assert.equal(screening.candidate,selection.candidate);
  return {pilot,measured,screening,selection};
}
export async function plan(dir,live=false){
  const {proof}=lower();
  assert.deepEqual(proof,read(dir,'binding'));
  const basis=read(dir,'basis');
  assert.equal(basis.source,identity(program()));
  assert(basis.scores>0&&basis.basis.length);
  const {pilot,measured,screening,selection}=decision(dir);
  const sample=read(dir,'lifecycle'),audit=read(dir,'diagnostic');
  const occupancy=history(audit);
  verifySample(sample);
  for(const p of [audit,sample])assert.equal(p.wasmSha256,selection.candidate);
  for(const name of Object.keys(sample.runs))assert(!Object.hasOwn(sample.runs[name],'pricing'));
  const stream=read(dir,'stream'),withdrawal=read(dir,'withdraw');
  for(const item of [stream,withdrawal]){
    assert.deepEqual(item.worker,sample.worker);
    assert.equal(item.wasmSha256,selection.candidate);
  }
  for(const field of ['text','usage','request'])assert.deepEqual(stream[field],read('prism/joins','stream')[field]);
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
  const site=read(dir,'site');
  assert.deepEqual(Object.entries(site).filter(([path])=>path.endsWith('.wasm')).map(([,hash])=>hash),[selection.selected]);
  if(!selection.promote)assert.deepEqual(site,read('prism/joins','site'));
  if(live){
    assert.deepEqual(site,current());
    assert.equal(publishedWorker(),sample.worker.workerSha256);
    assert.deepEqual(sample.worker,read('prism','worker'));
    const scripts=Object.keys(site).filter(p=>p.endsWith('.js')).map(p=>readFileSync(p,'utf8'));
    for(const marker of Object.keys(sample.binding.operand.telemetry.fields))assert(scripts.some(s=>s.includes(marker)),marker);
  }
  const steps=[];
  function add(id,value,files,...requires){
    const inputs=files.map(path=>[path,identity(readFileSync(path,'utf8'))]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const release=add('admitted-browser',await previous('prism/scaled'),['tools/scaled/verify.mjs','prism/joins/lifecycle.json']);
  const quotient=add('distinct-witnesses',proof,['tools/prices/demand.mjs','prism/obligations/observation.mjs',
    'pages/route.patch','tools/browser-fold.patch','tools/browser-ranks.patch'],release);
  const domain=add('numerical-domain',basis,['tools/prices/basis.mjs','tools/check-basis.rs',
    'tools/check-rank-rows.rs','tools/packed-simd.rs','tools/browser-ranks.rs','prism/products/symbols.rs','prism/products/disclosed.rs',
    'prism/products/consequence.rs','prism/products/rows.rs','prism/products/packed.rs'],quotient);
  const binding=add('publication-barrier',selection.candidate,['tools/prices/lower.mjs','tools/prices/build.sh',
    'tools/prices/check.cpp','test/browser-prices.test.mjs'],domain);
  const coverage=add('observed-execution',{audit,occupancy},['tools/prices/diagnostic.mjs','tools/prices/observe.mjs'],binding);
  const lifecycle=add('continuations',sample,['tools/prices/suite.mjs','tools/prices/site.mjs',
    'tools/ready/suite.mjs','tools/interleave/suite.mjs'],binding);
  const delivery=add('delivery',{stream,withdrawal},['tools/ready/stream.mjs','tools/interleave/withdraw.mjs'],lifecycle);
  const first=add('pilot',{pilot,screening},['tools/prices/trial.mjs'],binding);
  const timed=add('unmodified-worker',measured,['tools/scaled/trial.mjs','tools/interleave/trial.mjs',
    'tools/probe-browser.mjs','tools/prices/measure.sh'],binding);
  const verdict=add('critical-path',selection,['tools/joins/promote.mjs'],coverage,delivery,first,timed);
  add('selected-pages',site,['tools/prices/verify.mjs','tools/prices/qualify.sh','test/browser-prices-receipt.test.mjs'],verdict);
  return {graph:{action:'create',initialCredits:authority.checkpoint.credits,steps},selection};
}
export async function verify(dir,live=false){
  const {graph,selection}=await plan(dir,live);
  assert.deepEqual(read(dir,'selection'),selection);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue'){
    writeRecord(join(dir,'site.json'),current());
    const {graph,selection}=await plan(dir,true);
    const receipt=await issue(graph);
    console.log(check(graph,receipt));
    writeRecord(join(dir,'selection.json'),selection);
    writeRecord(join(dir,'equivalence.json'),receipt);
  }else console.log(await verify(dir,true));
}
