import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify as previous} from '../transport-credit/review.mjs';
import {affected,path} from './admit.mjs';
import {evidence} from './evidence.mjs';
import {read} from '../headers/verify.mjs';
// Await legacy browser compiler hooks before importing their shared verifier.
const {trials,checks}=await import('../platform/numerical-trial.mjs');
const {oracle}=await import('../occupied/verify.mjs');

export function profile(rows){
  const totals={};
  for(const row of rows){
    const [,gates,projection,,reverse,base,wasm]=row.split(',');
    const key=projection==='true'?'projection':'replay';
    const d=(totals[key]??={});
    const r=(d[reverse==='true'?'candidateFirst':'controlFirst']??={pairs:0,controlNs:0,candidateNs:0});
    assert(+gates>0);
    r.pairs++;
    r.controlNs+=Number(base);
    r.candidateNs+=Number(wasm);
    assert(Number.isSafeInteger(r.controlNs)&&Number.isSafeInteger(r.candidateNs));
  }
  return totals;
}

export async function qualify(published){
  const platform=await previous(published);
  const keys=['proposal','admission','permission','grant','owner','program','protocol','inspection','linked',
    'edges','rejection','mixed','equivalence','decision','meter','diagnostic','observed-prefill',
    'observed-stream','demand','exposure',...trials,...checks];
  for(const k of keys)assert.deepEqual(published(path+'/'+k+'.json'),read(path,k),k);
  const {receipt,decision,demand}=await evidence(path,'check',platform);
  const {gate,results,selected}=read(path,'decision');
  const {base,wasm,worker}=read(path,'owner');
  assert.equal(worker.workerSha256,platform.transportCredit.selected);
  assert.equal(base,platform.transportCredit.wasm);
  assert.equal(selected,gate.eligible?wasm:base);
  const observations=trials.map(id=>{
    const {before,after,sourceBytes,runtimePeakBytes,transportPeakBytes,counters,
      elapsedMs,firstMs,wallMs}=read(path,id);
    const load={before:before.load,after:after.load};
    const {routeMacs,transportWaitMicros,poolPeakBytes,poolRetiredBytes}=counters;
    return {id,load,elapsedMs,wallMs,firstMs,sourceBytes,runtimePeakBytes,transportPeakBytes,routeMacs,
      transportWaitMicros,poolPeakBytes,poolRetiredBytes};
  });
  return {...platform,radixSupport:{receipt,decision,base,wasm,selected,eligible:gate.eligible,
    failed:gate.missing,means:results.combined.endpoints,observations,
    isolated:profile(oracle(path).rows),demand,intervals:affected(platform.diagnostic)}};
}
if(import.meta.main){
  const {radixSupport}=await qualify(f=>JSON.parse(readFileSync(f)));
  console.log(JSON.stringify(radixSupport,null,2));
}
