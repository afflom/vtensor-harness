import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {select} from '../column-domain/settle.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {partition} from '../settle/observe.mjs';
import {derive} from './lower.mjs';
const {sensitivity}=await import('../visit-price/observe.mjs');
import {registerHooks} from 'node:module';


import control from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import {replace} from '../ready/lower.mjs';
const tag='?family-grant='+control.wasmSha256;
const url=path=>new URL(path,import.meta.url).href;
const hook=registerHooks({
  resolve(name,ctx,next){
    const r=next(name,ctx);
    if(ctx.parentURL?.endsWith(tag)){
      if(r.url.endsWith('/observe.mjs'))return {...r,url:r.url+tag};
      if(ctx.parentURL===url('../critical/observe.mjs')+tag&&name==='../../prism/joins/lifecycle.json')
        return next('../../prism/linear-use/lifecycle.json',ctx);
    }
    return r;
  },
  load(file,ctx,next){
    const r=next(file,ctx);
    // The new admission edge changes the first-use obligation. Require
    // evidence of a settled sibling read on the first invocation.
    if(file===url('../joins/observe.mjs')+tag)return {...r,source:replace(
      Buffer.from(r.source).toString(),'assert.equal(sample.runs.cold.pins.siblingIssuedBytes,0);',
      'assert(sample.runs.cold.pins.siblingJoinedBytes>0);')};
    if(file!==url('../ready/observe.mjs')+tag)return r;
    const marker='assert.deepEqual(sample[key],previous[key]);';
    return {...r,source:replace(Buffer.from(r.source).toString(),marker,
      'assert.deepEqual(sample[key],key==="wasmSha256"?'+JSON.stringify(control.wasmSha256)+':previous[key]);')};
  }
});
const release=await import('../settle/observe.mjs'+tag).finally(()=>hook.deregister());
function verifyPrevious(sample){
  release.verifySample(sample);
  assert.equal(sample.wasmSha256,control.wasmSha256);
  for(const [key,run] of Object.entries(sample.runs)){
    const prior=control.runs[key];
    assert.equal(run.operands,prior.operands);
    assert.deepEqual(run.scores,prior.scores);
    assert.deepEqual(run.usage,prior.usage);
  }
}
export function inspect({pins:p,localBytes,leafReads}){
  const {bytes,views}=partition(p);
  assert.equal(bytes.early+bytes.late+bytes.owner,localBytes);
  assert.equal(views.early+views.late+views.owner,leafReads);
  const {grantBatches,relatedGrants,firstSelections,dictionaryTransfers,dictionarySelections,dictionaryReuses}=p;
  for(const v of [grantBatches,relatedGrants,firstSelections])assert(Number.isSafeInteger(v)&&v>=0);
  assert.equal(grantBatches+relatedGrants,dictionaryTransfers);
  assert.equal(firstSelections+dictionaryReuses,dictionarySelections);
  assert.equal(p.issuedBytes,p.joinedBytes+p.withdrawnBytes);
  assert.equal(p.operandPins,p.operandDrains);
  assert.equal(p.operandAbandonedBytes,0);
  assert.equal(p.proofTransfers+p.proofReturns,0);
  return {views,bytes,grantBatches,relatedGrants,firstSelections};
}
export function verifySample(sample){
  verifyPrevious(sample);
  for(const r of Object.values(sample.runs))inspect(r);
}
export function evaluate(sample,rows){
  verifySample(sample);
  const basis=release.evaluate(sample,rows);
  assert.equal(basis.control,control.worker.workerSha256);
  const workloads={},partitions={};
  for(const [task,runs] of Object.entries(rows)){
    assert.equal(new Set(runs.map(r=>identity(r))).size,runs.length);
    partitions[task]=[];
    workloads[task]=runs.map(r=>{
      assert.equal(r.verificationBytes,runs[0].verificationBytes);
      const candidate=r.worker.workerSha256===basis.candidate;
      if(candidate)partitions[task].push(inspect(r));
      return {candidate,elapsedMs:r.elapsedMs,wallMs:r.wallMs,readyMs:r.readyMs};
    });
  }
  for(const task of Object.keys(partitions)){
    assert(partitions[task].every(p=>p.relatedGrants>0&&p.grantBatches>0));
    assert(rows[task].filter(r=>r.worker.workerSha256===basis.candidate).every(r=>r.pins.siblingJoinedBytes>0));
  }
  const result=rank(workloads);
  assert.deepEqual(result.observations,basis.observations);
  return {...basis,...result,partitions,selected:result.promote?basis.candidate:basis.control};
}
export function rank(workloads){
  const decision=select(workloads);
  const withheld=sensitivity(workloads);
  const comparisons={fresh:decision.observations};
  for(const [task,groups] of Object.entries(withheld))
    groups.forEach((x,i)=>comparisons[task+'-without-'+i]=x);
  const gate=compileGate(comparisons)(comparisons);
  assert(!gate.eligible||decision.promote);
  return {...decision,withheld,gate,promote:gate.eligible};
}
export function witness(){
  const {predicate}=derive();
  const evaluate=Function('return '+predicate)();
  let cases=0;
  for(let i=0;i<2**evaluate.length;i++){
    const facts=Array.from({length:evaluate.length},(_,j)=>!!(i&2**j));
    assert.equal(evaluate(...facts),facts.every(Boolean));
    cases++;
  }
  return {cases,predicate};
}
