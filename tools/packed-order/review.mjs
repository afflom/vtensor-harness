import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify as previous} from '../publication-cut/review.mjs';
import {affected,path} from './admit.mjs';
import {read} from '../headers/verify.mjs';
const {realize,verify}=await import('./verify.mjs');
const {replay}=await import('./account.mjs');
const {trials,checks}=await import('../platform/numerical-trial.mjs');

export function traversals({records}){
  // Each arm traverses every shape in both timing orders. These timings
  // do not include the browser worker, sampling, reads, or verification.
  return Object.entries(Object.groupBy(records,r=>r.suffix)).map(([name,group])=>{
    const [control,candidate]=[0,1].map(arm=>group.reduce((total,{times})=>
      total+times[arm].reduce((a,b)=>a+b)/times[arm].length,0));
    return {name,shapes:group.length,control,candidate};
  });
}
export async function qualify(published){
  const platform=await previous(published);
  for(const k of ['proposal','admission','permission','grant','program','oracle','linked','rows','outlined',
    'owner','protocol','decision','equivalence','meter','accounting',...trials,...checks])
    assert.deepEqual(published(path+'/'+k+'.json'),read(path,k),k);
  const receipt=await verify(path,'check',platform);
  const traffic=await replay(path);
  const {owner,witness}=realize(path);
  const {base,wasm,worker}=owner;
  assert.equal(base,platform.publicationCut.wasm);
  assert.equal(worker.workerSha256,platform.transportCredit.selected);
  const {gate,results,selected}=read(path,'decision');
  assert.equal(selected,gate.eligible?wasm:base);
  const {proof,sweep,execution,coverage}=witness;
  const observations=trials.map(id=>{
    const {sourceBytes,runtimePeakBytes,transportPeakBytes,counters,elapsedMs,firstMs,wallMs}=read(path,id);
    const {routeMacs,transportWaitMicros,poolPeakBytes,poolRetiredBytes}=counters;
    return {id,elapsedMs,firstMs,wallMs,sourceBytes,runtimePeakBytes,transportPeakBytes,
      routeMacs,transportWaitMicros,poolPeakBytes,poolRetiredBytes};
  });
  return {...platform,packedOrder:{receipt,traffic,base,wasm,selected,plans:proof.plans,sweep,coverage,
    intervals:affected(platform.diagnostic),isolated:traversals(execution),observations,
    eligible:gate.eligible,failed:gate.missing,means:results.combined.endpoints}};
}
if(import.meta.main){
  const {packedOrder}=await qualify(f=>JSON.parse(readFileSync(f)));
  console.log(JSON.stringify(packedOrder,null,2));
}
