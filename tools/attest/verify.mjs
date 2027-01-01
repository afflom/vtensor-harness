// A new worker has its own physical identity. Keep every historical
// numerical check pinned to the worker that actually executed it.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {check,writeRecord,issue} from '../qualify-flows.mjs';
import {decision} from '../demand/decision.mjs';
import {worker} from '../demand/outcomes.mjs';
import {verify as predecessor} from '../components/verify.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {host} from './lower.mjs';
import prior from '../../prism/components/browser.json' with {type:'json'};
import controls from '../../prism/demand/paired.json' with {type:'json'};
import verifier from '../../prism/verifier.json' with {type:'json'};
import product from '../../prism/qwen.json' with {type:'json'};
import reference from '../../prism/verification.json' with {type:'json'};
import capacity from '../../prism/components/equivalence.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const source=f=>identity(readFileSync(f,'utf8'));

export function compare(samples,candidate){
  const control=prior.worker;
  assert.equal(candidate.modelKappa,control.modelKappa);
  assert.notEqual(candidate.workerSha256,control.workerSha256);
  for(const hash of [candidate.moduleSha256,candidate.workerSha256])assert.match(hash,/^[0-9a-f]{64}$/);
  const comparison=decision(samples,control,candidate);
  assert(samples.every(row=>row.workers===samples[0].workers));
  for(const row of samples){
    assert.deepEqual(row.usage,prior.runs.prefill.usage);
    assert.deepEqual(row.scores,reference.coding.native);
    assert(row.wallMs>=row.elapsedMs);
    assert([row.hashMicros,row.verificationBytes,row.workers].every(n=>Number.isSafeInteger(n)&&n>0));
    const lanes=row.module===control.moduleSha256?1:Math.min(row.workers,product.geometry.expert_used_count);
    assert.equal(row.verificationBytes,(1+lanes)*verifier.bytes);
    for(const key of ['sourceBytes','leafReads','firstVerifyBytes','firstInstallBytes','transportPeakBytes'])
      assert.equal(row[key],controls[0][key],key);
  }
  // Launch includes binding, activation, execution and shutdown. Do not
  // sum nested spans or subtract overlapping CPU work from elapsed time.
  for(const [i,pair] of comparison.pairs.entries()){
    const [a,b]=samples.slice(i*2,i*2+2);
    const [left,right]=pair.reverse?[b,a]:[a,b];
    pair.wallMs=right.wallMs-left.wallMs;
    pair.verificationBytes=right.verificationBytes-left.verificationBytes;
    pair.hashMicros=right.hashMicros-left.hashMicros;
  }
  return comparison;
}
export async function plan(dir){
  const {compiled,...binding}=await host();
  const {samples,candidate,workerBinding}=read(dir,'measurements');
  assert.deepEqual(binding,workerBinding);
  assert.equal(identity(compiled['weight-reader']),binding.modules['weight-reader']);
  const comparison=compare(samples,candidate);
  const steps=[];
  const add=(id,value,...requires)=>{
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  };
  const root=add('baseline',[await predecessor('prism/components'),prior.worker,prior.wasmSha256]);
  const payload=add('payload',[verifier.source,verifier.bytes,...['src/prism/gather.mjs',
    'src/prism/payload.mjs','src/prism/residency.mjs','pages/bind-worker.mjs'].map(source)],root);
  const reservation=add('activation',[product.geometry.expert_used_count,binding,candidate,
    ...['tools/attest/lanes.mjs','tools/attest/lower.mjs'].map(source)],payload);
  const gather=add('read-barrier',[source('test/attest.test.mjs'),source('tools/attest/trial.mjs')],reservation);
  const trials=samples.map((trial,index)=>add('measured-'+index,trial,gather));
  add('admission',[comparison,source('tools/demand/decision.mjs'),source('tools/attest/verify.mjs'),
    source('tools/attest/reproduce.sh')],...trials);
  return {action:'create',initialCredits:capacity.checkpoint.credits,steps};
}
export async function verify(dir){
  return check(await plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action,file,build]=process.argv.slice(2);
  if(action==='measure'){
    const samples=readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
    const candidate=worker(build);
    const workerBinding=read(build,'attest');
    console.log(compare(samples,candidate));
    writeRecord(join(dir,'measurements.json'),{samples,candidate,workerBinding});
  }else if(action==='plan')console.log(JSON.stringify(await plan(dir)));
  else{
    if(action==='issue')writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir)));
    console.log(await verify(dir));
  }
}
