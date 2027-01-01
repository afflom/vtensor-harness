import {predecessor as archivedInput} from '../linear-use/history.mjs';
import {predecessor} from '../ready/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as previous} from '../extent-team/verify.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import {current} from '../continuous/check-site.mjs';
import {verify as verifyDirectory} from './proof.mjs';
import {lower} from './site.mjs';
import {verifySample} from './observe.mjs';
import {compare} from './compare.mjs';
import {verifyPins} from '../pins/sample.mjs';
import authority from '../../prism/extent-team/equivalence.json' with {type:'json'};
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
export async function plan(dir,live=false){
  const catalog=read(dir,'catalog'),coordinates=read(dir,'coordinates');
  const commitment=verifyDirectory(coordinates,catalog);
  const {compiled,...binding}=await lower();
  const reader=compiled['weight-reader'];
  assert.equal(binding.fixedDirectory,catalog.key);
  const sample=read(dir,'lifecycle');
  verifySample(sample);
  assert.deepEqual(sample.binding,binding);
  const pairs=read(dir,'pairs'),cost=compare(pairs,binding);
  assert(cost.candidate.loadMs<cost.control.loadMs&&cost.candidate.readyMs<cost.control.readyMs);
  const refusal=read(dir,'refused');
  assert.equal(refusal.reader,binding.modules['weight-reader']);
  assert.deepEqual(refusal.worker,sample.worker);
  assert.equal(refusal.bytes,coordinates.requests[0][3]);
  assert.equal(refusal.hits,1);
  assert.equal(refusal.reason,'Weight frame address mismatch');
  const stream=read(dir,'stream');
  const {chat_template_kwargs,...request}=read('prism','fresh-request');
  assert.equal(stream.request,identity(request));
  assert.equal(stream.wasmSha256,sample.wasmSha256);
  assert(stream.firstMs>0&&stream.totalMs>=stream.firstMs);
  assert(stream.usage.generated>0&&stream.usage.cached===0&&stream.text.trim());
  const withdrawal=read(dir,'withdraw');
  assert.equal(withdrawal.wasmSha256,sample.wasmSha256);
  assert.deepEqual(withdrawal.worker,sample.worker);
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
  assert.deepEqual(Object.entries(site).filter(([p])=>p.endsWith('.wasm')).map(([,v])=>v),[sample.wasmSha256]);
  if(live){
    assert.deepEqual(site,current());
    assert.equal(publishedWorker(),sample.worker.workerSha256);
    assert.deepEqual(sample.worker,read('prism','worker'));
    const scripts=Object.keys(site).filter(p=>p.endsWith('.js')).map(p=>readFileSync(p,'utf8'));
    for(const marker of ['Incomplete fixed operand','Invalid browser operand lease','Unsettled verification lane',
        'Missing verified row binding','Unbound expert dictionary',...Object.keys(binding.operand.telemetry.fields)])
      assert(scripts.some(s=>s.includes(marker)),marker);
    for(const data of [catalog.seal,catalog.encoded,'Unbound fixed frame directory']){
      assert(reader.includes(data)&&scripts.some(s=>s.includes(data)),'Missing deployed directory');
    }
  }
  const steps=[];
  function add(id,value,files,...requires){
    const inputs=files.map(path=>[path,(path==='tools/extent-team/verify.mjs'?archivedInput:predecessor)(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const baseline=add('verified-startup',await previous('prism/extent-team'),
    ['tools/extent-team/verify.mjs','tools/loader/history.mjs','prism/loader/predecessor.json']);
  const domain=add('fixed-frames',[commitment,coordinates],
    ['tools/loader/trace.mjs','tools/loader/proof.mjs','prism/boundaries/observations.json'],baseline);
  const directory=add('address-projection',catalog,
    ['tools/loader/catalog.mjs','tools/loader/directory.mjs','tools/loader/site.mjs','test/loader.test.mjs'],domain);
  const receiver=add('receiver-authority',[binding,refusal],
    ['tools/loader/refuse.mjs','src/prism/transport.mjs','src/host/kappa-store.mjs'],directory);
  const inference=add('numerical-continuity',sample,['tools/loader/suite.mjs','tools/loader/observe.mjs'],receiver);
  const delivery=add('chat-stream',stream,['tools/interleave/stream.mjs','prism/fresh-request.json'],inference);
  const release=add('withdrawal',withdrawal,['tools/interleave/withdraw.mjs'],receiver);
  const costs=add('paired-observations',{pairs,cost},
    ['tools/loader/compare.mjs','tools/loader/trial.mjs','tools/pins/trial.mjs'],receiver);
  add('pages',site,['tools/loader/verify.mjs','tools/loader/seal.sh','tools/loader/qualify.sh',
    'test/delivery.test.mjs','test/pages.test.mjs'],delivery,release,costs);
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue'){
    writeRecord(join(dir,'site.json'),current());
    const graph=await plan(dir,true);
    const receipt=await issue(graph);
    console.log(check(graph,receipt));
    writeRecord(join(dir,'equivalence.json'),receipt);
  }else console.log(await verify(dir,true));
}
