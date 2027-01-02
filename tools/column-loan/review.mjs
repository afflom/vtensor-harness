import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify as previous} from '../radix-support/review.mjs';
import {affected,path} from './admit.mjs';
import {read} from '../headers/verify.mjs';
const {realize,verify}=await import('./verify.mjs');
const {trials,checks}=await import('../platform/numerical-trial.mjs');
const {geometry}=await import('../grid-index/verify.mjs');

export async function qualify(published){
  const platform=await previous(published);
  for(const k of ['proposal','admission','permission','grant','program','instructions','rows','shared',
    'scales','owner','protocol','decision','equivalence',...trials,...checks])
    assert.deepEqual(published(path+'/'+k+'.json'),read(path,k),k);
  const receipt=await verify(path,'check',platform);
  const {owner,witness}=realize(path);
  const {base,wasm,worker}=owner;
  assert.equal(base,platform.radixSupport.selected);
  assert.equal(worker.workerSha256,platform.transportCredit.selected);
  const {gate,results,selected}=read(path,'decision');
  assert.equal(selected,gate.eligible?wasm:base);
  const {outputs,sites,limits,historical}=witness;
  const isolated=geometry(witness.rows).map(({width,rows,suffix,prices})=>{
    const shared=prices.filter(row=>row.columns>1);
    return {width,rows,suffix,shared:shared.length,faster:shared.filter(p=>p.candidate<p.control).length};
  });
  const observations=trials.map(id=>{
    const {before,after,sourceBytes,runtimePeakBytes,transportPeakBytes,counters,
      elapsedMs,firstMs,wallMs}=read(path,id);
    const {routeMacs,transportWaitMicros,poolPeakBytes,poolRetiredBytes}=counters;
    return {id,before:before.load,after:after.load,elapsedMs,firstMs,wallMs,sourceBytes,runtimePeakBytes,
      transportPeakBytes,routeMacs,transportWaitMicros,poolPeakBytes,poolRetiredBytes};
  });
  return {...platform,columnLoan:{receipt,base,wasm,selected,outputs,limits,sites,historical,
    intervals:affected(platform.diagnostic),isolated,observations,eligible:gate.eligible,
    failed:gate.missing,means:results.combined.endpoints}};
}
if(import.meta.main){
  const {columnLoan}=await qualify(f=>JSON.parse(readFileSync(f)));
  console.log(JSON.stringify(columnLoan,null,2));
}
