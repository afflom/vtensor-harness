import {predecessor as archivedInput} from '../linear-use/history.mjs';
import {predecessor} from '../extent-team/history.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {lower} from './lower.mjs';
import {compare} from './compare.mjs';
import {verify as previous} from '../pins/verify.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import {current} from '../continuous/check-site.mjs';
import {deployed} from '../equations/verify.mjs';
import authority from '../../prism/pins/equivalence.json' with {type:'json'};

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export async function plan(dir,live=false){
  const control=read(dir,'control'),candidate=read(dir,'lifecycle');
  const samples=read(dir,'orders');
  const comparison=compare(control,candidate,samples);
  for(const delta of comparison.deltas){
    assert(delta.elapsedMs<0&&delta.wallMs<0,"Unresolved browser performance trade-off");
  }
  const image=read(dir,'image'),instructions=read(dir,'instructions');
  assert.match(image.original,/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
  const original=execFileSync('git',['cat-file','blob',image.original],{maxBuffer:image.bytes});
  assert.equal(original.length,image.bytes);
  assert.equal(sha(original),control.wasmSha256);
  assert.equal(image.wasmSha256,candidate.wasmSha256);
  const {proof}=lower(readFileSync('prism/products/rows.rs','utf8'));
  assert.deepEqual(proof,read(dir,'coordinates'));
  assert(Number.isSafeInteger(image.cases)&&image.cases>0);
  assert(instructions.control.lane>instructions.candidate.lane);
  assert(instructions.candidate.dot>0);
  const withdraw=read(dir,'withdraw');
  assert.equal(withdraw.wasmSha256,candidate.wasmSha256);
  assert.deepEqual(withdraw.worker,candidate.worker);
  assert.equal(withdraw.aborted,true);
  assert.equal(withdraw.queued,'AbortError');
  assert.equal(withdraw.outcome,'cancelled');
  assert.deepEqual(withdraw.scores,candidate.runs.cold.scores);
  assert.deepEqual(withdraw.usage,candidate.runs.cold.usage);
  for(const pins of [withdraw.withdrawn,withdraw.survivor]){
    verifyPins(pins);
    assert(pins.operandPins>0);
  }
  const chat=read(dir,'stream');
  const {chat_template_kwargs,...request}=read('prism','fresh-request');
  assert.equal(chat.wasmSha256,candidate.wasmSha256);
  assert.equal(chat.request,identity(request));
  assert(chat.firstMs>0&&chat.totalMs>=chat.firstMs&&chat.text.trim());
  assert.equal(chat.usage.cached,0);
  assert(chat.usage.generated>0);
  const site=read(dir,'site');
  assert.deepEqual(Object.entries(site).filter(([f])=>f.endsWith('.wasm')).map(([,v])=>v),[image.wasmSha256]);
  if(live){
    assert.deepEqual(site,current());
    assert.equal(sha(deployed()),image.wasmSha256);
    assert.equal(publishedWorker(),candidate.worker.workerSha256);
    assert.deepEqual(read('prism','worker'),candidate.worker);
    const scripts=Object.keys(site).filter(f=>f.endsWith('.js')).map(f=>readFileSync(f,'utf8'));
    for(const term of ['Invalid browser operand lease','Unsettled verification lane',
      'Missing verified row binding','Unbound expert dictionary',candidate.binding.operand.record.key,
      ...Object.keys(candidate.binding.operand.telemetry.fields)])assert(scripts.some(s=>s.includes(term)),term);
  }
  const steps=[];
  function add(id,value,paths,...requires){
    const inputs=paths.map(path=>[path,(path==='tools/interleave/history.mjs'?archivedInput:predecessor)(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const prior=add('operand-authority',await previous('prism/pins'),
    ['tools/pins/verify.mjs','tools/subwords/verify.mjs','tools/interleave/history.mjs','prism/interleave/predecessor.json']);
  const relation=add('coordinate-bijection',proof,['prism/products/rows.rs','tools/interleave/lower.mjs'],prior);
  const arithmetic=add('signed-fold',image.cases,['tools/interleave/check.rs','tools/interleave/check.mjs',
    'test/browser-coordinates.test.mjs'],relation);
  const realization=add('browser-simd',[image,instructions],['tools/interleave/control.sh','tools/interleave/build.sh',
    'tools/interleave/inspect.sh','tools/lanes/browser.sh'],arithmetic);
  const outcomes=add('ordered-operands',[control,candidate],['tools/interleave/suite.mjs','tools/interleave/observe.mjs'],realization);
  const stream=add('chat-stream',chat,['tools/interleave/stream.mjs','prism/fresh-request.json'],outcomes);
  const release=add('cancellation',withdraw,['tools/interleave/withdraw.mjs','tools/pins/withdraw.mjs'],realization);
  const costs=add('execution-costs',[samples,comparison],['tools/interleave/trial.mjs',
    'tools/interleave/compare.mjs','tools/interleave/evaluate.sh'],outcomes);
  add('pages',site,['tools/interleave/verify.mjs','tools/interleave/qualify.sh','tools/interleave/publish.sh','tools/interleave/record.sh','tools/interleave/seal.sh',
    'test/pages.test.mjs','test/delivery.test.mjs'],costs,release,stream);
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue'){
    writeRecord(join(dir,'site.json'),current());
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,true)));
  }
  console.log(await verify(dir,true));
}
