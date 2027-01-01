import {predecessor as archivedInput} from '../linear-use/history.mjs';
import {predecessor} from '../joins/history.mjs';
import {costEvidence} from './decision.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as previous} from '../loader/verify.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import {current} from '../continuous/check-site.mjs';
import {bundle,hash} from '../pins/lower.mjs';
import {program} from '../pins/program.mjs';
import {lower} from './site.mjs';
import {prelude} from './lower.mjs';
import {verifySample} from './observe.mjs';
import {verifySample as verifyPrevious} from '../loader/observe.mjs';
import {compare} from './compare.mjs';
import {verifyPins} from '../pins/sample.mjs';
import parent from '../../prism/loader/lifecycle.json' with {type:'json'};
import authority from '../../prism/loader/equivalence.json' with {type:'json'};
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
export function embeddedWorker(scripts){
    const [match]=scripts.flatMap(s=>[...s.matchAll(/`(var PrismFrame=(?:[^\\`]|\\[\s\S])*)`/g)]);
    return match[1].replace(/\\([\s\S])/g,'$1');
}
export async function verifyDelivery(dir,live,sample,compiled,binding,prelude,predecessorCode,parent,markers=[]){
  const stream=read(dir,'stream');
  const {chat_template_kwargs,...request}=read('prism','fresh-request');
  assert.equal(stream.request,identity(request));
  assert.deepEqual(stream.worker,sample.worker);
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
        'Missing verified row binding','Unbound expert dictionary','Unbound fixed frame directory',
        'Invalid transport capacity','Unbound verification destination',...Object.keys(binding.operand.telemetry.fields)])
      assert(scripts.some(s=>s.includes(marker)),marker);
    for(const marker of markers)assert(scripts.some(s=>s.includes(marker)),marker);
    const catalog=read('prism/loader','catalog');
    for(const marker of [catalog.seal,catalog.encoded])
      assert(compiled['weight-reader'].includes(marker)&&scripts.some(s=>s.includes(marker)));
    const worker=embeddedWorker(scripts);
    const prefix=await prelude();
    assert(worker.startsWith(prefix));
    assert.equal(hash(worker),sample.worker.workerSha256);
    assert.equal(hash(await predecessorCode()+worker.slice(prefix.length)),parent.worker.workerSha256);
  }
  return {stream,withdrawal,site};
}
export async function plan(dir,live=false){
  const {compiled,...binding}=await lower();
  const sample=read(dir,'lifecycle');
  verifySample(sample);
  const control=read(dir,'control');
  verifyPrevious(control);
  assert.deepEqual(control.worker,parent.worker);
  for(const [name,run] of Object.entries(control.runs))assert.equal(run.operands,sample.runs[name].operands);
  assert.deepEqual(sample.binding,binding);
  const pairs=read(dir,'pairs'),cost=compare(pairs,sample);
  const isolated=read(dir,"isolated"),experiments=costEvidence(pairs,isolated);
  const {stream,withdrawal,site}=await verifyDelivery(dir,live,sample,compiled,binding,
    prelude,()=>bundle(program()),parent);
  const steps=[];
  function add(id,value,files,...requires){
    const inputs=files.map(path=>[path,(path==='tools/loader/verify.mjs'?archivedInput:predecessor)(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const baseline=add('source-authority',await previous('prism/loader'),
    ['tools/loader/verify.mjs','tools/ready/history.mjs','prism/ready/predecessor.json']);
  const demand=add('transport-eligibility',binding.operand.record,['prism/obligations/equations.json',
    'tools/ready/transport.mjs','tools/pins/program.mjs','tools/pins/owner.mjs'],baseline);
  const proof=add('verification',binding.operand.prelude,['tools/ready/lower.mjs','tools/pins/lanes.mjs',
    'tools/pins/lane.mjs','src/prism/payload.mjs'],demand);
  const owner=add('joined-publication',binding,['tools/ready/site.mjs','test/browser-ready.test.mjs',
    'tools/pins/ingress.mjs','src/prism/gather.mjs'],proof);
  const inference=add('numerical-continuity',sample,['tools/ready/suite.mjs','tools/ready/observe.mjs'],owner);
  const delivery=add('chat-stream',stream,['tools/ready/stream.mjs','prism/fresh-request.json'],inference);
  const release=add('withdrawal',withdrawal,['tools/interleave/withdraw.mjs'],owner);
  const costs=add('paired-observations',{pairs,cost,experiments,isolated,control},
    ['tools/ready/decision.mjs','tools/ready/compare.mjs','tools/ready/trial.mjs','tools/pins/trial.mjs'],owner);
  add('pages',site,['tools/ready/verify.mjs','tools/ready/seal.sh','tools/ready/qualify.sh',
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
