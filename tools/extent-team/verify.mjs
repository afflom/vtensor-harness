import {predecessor as archivedInput} from '../linear-use/history.mjs';
import {predecessor} from '../loader/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as previous} from '../interleave/verify.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import {current} from '../continuous/check-site.mjs';
import {validate} from './catalog.mjs';
import {lower} from './site.mjs';
import {verifySample} from './observe.mjs';
import {compare} from './compare.mjs';
import {verifyPins} from '../pins/sample.mjs';
import reference from '../../prism/interleave/lifecycle.json' with {type:'json'};
import authority from '../../prism/interleave/equivalence.json' with {type:'json'};
import verifier from '../../prism/verifier.json' with {type:'json'};
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
export async function plan(dir,live=false){
  const catalog=read(dir,'catalog'),jobs=validate(catalog);
  const verified=jobs.reduce((s,job)=>s+job.bytes,0);
  const {compiled,...binding}=await lower();
  assert.equal(catalog.key,binding.fixedProof);
  const sample=read(dir,'lifecycle');
  verifySample(sample);
  assert.deepEqual(sample.binding,binding);
  const probe=read(dir,'chromium');
  const end=jobs.reduce((x,y)=>x.coordinate>y.coordinate?x:y);
  assert.deepEqual(probe.position,{shard:end.shard,offset:end.start+end.bytes-1});
  assert.equal(probe.startup,binding.modules.startup);
  assert.equal(probe.root,sample.weights);
  assert.equal(probe.verified,verified);
  assert.equal(probe.outcome,'AbortError');
  assert.equal(probe.refusal,'Fixed extent identity mismatch');
  assert.equal(probe.repeated,0);
  assert.equal(probe.failed.created,probe.failed.retired);
  for(const n of [probe.recovered,probe.fresh,probe.reopened,probe.shared.reads])assert.equal(n,jobs.length);
  assert.equal(probe.shared.bytes,verified);
  for(const phase of [probe,probe.shared]){
    assert(phase.created>0&&phase.created===phase.retired);
    assert(phase.peak>0&&phase.peak<=Math.min(jobs.length,probe.available));
  }
  const pairs=read(dir,'pairs'),cost=compare(pairs,binding,verified);
  const isolated=read(dir,'startup');
  const old=reference.binding.modules.startup,now=binding.modules.startup;
  const order=[old,now,now,old];
  assert(isolated.length&&isolated.length%order.length===0);
  for(const [i,r] of isolated.entries()){
    assert.equal(r.startup,order[i%order.length]);
    assert.equal(r.verifiedBytes,verified);
    assert.equal(r.root,sample.weights);
    assert.equal(r.workers,isolated[0].workers);
    assert(Number.isFinite(r.verifyMs)&&r.verifyMs>0);
  }
  const duration=key=>isolated.filter(x=>x.startup===key).reduce((s,x)=>s+x.verifyMs,0);
  assert(duration(now)<duration(old)&&cost.candidate.verifyMs<cost.control.verifyMs);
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
    for(const job of jobs)assert(scripts.some(s=>s.includes(job.kappa)),job.coordinate);
  }
  const steps=[];
  function add(id,value,files,...requires){
    const inputs=files.map(path=>[path,(path==='tools/interleave/verify.mjs'?archivedInput:predecessor)(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const baseline=add('browser-reference',await previous('prism/interleave'),
    ['tools/interleave/verify.mjs','tools/extent-team/history.mjs','prism/extent-team/predecessor.json']);
  const intervals=add('ordered-complement',catalog,
    ['tools/extent-team/catalog.mjs','tools/extent-team/partition.mjs','prism/placement/observations.json','prism/segments/catalog.json'],baseline);
  const executable=add('verification-domain',{binding,verifier:verifier.source},
    ['tools/extent-team/team.mjs','tools/extent-team/site.mjs','tools/activation/snapshots.mjs','native/activation/domain.mjs',
      'tools/activation/worker.mjs','test/extent-team.test.mjs'],intervals);
  const join=add('proof-ownership',probe,['tools/extent-team/chromium.mjs'],executable);
  const inference=add('numerical-continuity',sample,['tools/extent-team/suite.mjs','tools/extent-team/observe.mjs'],join);
  const cancel=add('withdrawal',withdrawal,['tools/interleave/withdraw.mjs'],join);
  const costs=add('paired-observations',{pairs,cost,isolated},
    ['tools/extent-team/compare.mjs','tools/extent-team/trial.mjs','tools/extent-team/startup.mjs','tools/pins/trial.mjs'],executable);
  add('pages',site,['tools/extent-team/verify.mjs','tools/extent-team/seal.sh','tools/extent-team/qualify.sh',
    'test/delivery.test.mjs','test/pages.test.mjs'],inference,cancel,costs);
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
