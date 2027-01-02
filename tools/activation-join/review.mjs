import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify as previous} from '../column-loan/review.mjs';
import {read} from '../headers/verify.mjs';
import {elapsed} from '../../prism/obligations/elapsed.mjs';
import {path} from './admit.mjs';
const {launches,sessions,verify}=await import('./verify.mjs');
export const records=['admission','proposal','permission','grant','owner','candidate','held',
  'missing','damage','gap','lifecycle','withdraw','protocol','worker','equivalence','decision',...launches,...sessions];

// Read only spans with established nesting. Parallel proof, read and
// arithmetic counters stay on their own lanes. Keep the release gate on
// original timestamps. The derived ledger uses integer microseconds.
const readyMs={mountMs:{},verifyMs:{},loadMs:{}};
const clocks={
  prefill:elapsed({wallMs:{readyMs,elapsedMs:{}}}),
  stream:elapsed({wallMs:{readyMs,elapsedMs:{firstMs:{}}}}),
  application:elapsed({wallMs:{appMs:{},activationMs:{},completionMs:{signatureMs:{}}}})
};

export function exclusive(row){
  const {chat,wallMs}=row;
  const intervals=chat?
    {wallMs,appMs:chat.appMs,activationMs:chat.activationMs,completionMs:chat.completionMs,signatureMs:chat.signatureMs}:
    {wallMs,mountMs:row.mountMs,verifyMs:row.verifyMs,loadMs:row.loadMs,readyMs:row.readyMs,elapsedMs:row.elapsedMs,
      ...(row.task==='stream'?{firstMs:row.firstMs}:{})};
  const {plan,partition}=clocks[chat?'application':row.task];
  const us=Object.fromEntries(Object.entries(intervals).map(([k,v])=>[k,Math.round(v*1000)]));
  const parts=partition(us);
  assert.equal(Object.values(parts).reduce((a,b)=>a+b,0),us.wallMs);
  return {program:plan.key,totalUs:us.wallMs,
    exclusiveUs:Object.fromEntries(Object.entries(parts).map(([k,v])=>[k.slice(0,-2),v]))};
}

export async function qualify(published){
  const platform=await previous(published);
  for(const k of records)assert.deepEqual(published(path+'/'+k+'.json'),read(path,k),k);
  const receipt=await verify(path,'check',platform);
  const {worker,application,selected,eligible}=read(path,'decision');
  const shell=read(path,'candidate'),owner=read(path,'owner');
  assert.equal(owner.wasm,platform.columnLoan.wasm);
  const workerClocks=worker.results.combined.endpoints;
  const userClocks=application.checks.combined;
  const observations=launches.map(id=>{
    const {before,after,arm,task,mountMs,verifyMs,loadMs,readyMs,elapsedMs,firstMs,wallMs,
      joint,preflight,loaderBytes,sourceBytes,runtimePeakBytes,transportPeakBytes,counters}=read(path,id);
    const {routeMacs,operandPins,operandDrains,transportWaitMicros,poolPeakBytes,poolCapacityBytes,
      poolRetiredBytes,siblingIssuedBytes,siblingJoinedBytes,siblingWithdrawnBytes}=counters;
    return {id,before:before.load,after:after.load,arm,task,mountMs,verifyMs,loadMs,readyMs,elapsedMs,firstMs,
      wallMs,joint,preflight,loaderBytes,sourceBytes,runtimePeakBytes,transportPeakBytes,routeMacs,operandPins,
      operandDrains,transportWaitMicros,poolPeakBytes,poolCapacityBytes,poolRetiredBytes,siblingIssuedBytes,
      siblingJoinedBytes,siblingWithdrawnBytes};
  });
  const timelines=Object.fromEntries([...launches,...sessions.filter(k=>!k.endsWith('.usage'))]
    .map(id=>[id,exclusive(read(path,id))]));
  return {...platform,activationJoin:{receipt,eligible,selected,candidate:shell.address,wasm:owner.wasm,
    relation:owner.relation,workerClocks,userClocks,observations,timelines,
    deficits:{worker:worker.gate.missing,application:application.gate.missing}}};
}
if(import.meta.main){
  const {activationJoin}=await qualify(f=>JSON.parse(readFileSync(f)));
  console.log(JSON.stringify(activationJoin,null,2));
}
