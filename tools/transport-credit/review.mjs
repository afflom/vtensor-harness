import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installed} from '../reader-join/installed.mjs';
import {read} from '../headers/verify.mjs';
import {charge,verify} from './verify.mjs';
import {path} from './admit.mjs';
const {phases,tasks}=await import('../proof-owner/protocol.mjs');

export async function qualify(published){
  const platform=await installed(published);
  const keys=['proposal','admission','permission','owner','protocol','grant','decision','equivalence',
    ...['gap','damage','lifecycle'].map(t=>'check-candidate-'+t)];
  const observations=[];
  for(const [phase,arms] of Object.entries(phases))for(const task of tasks)for(const arm of arms){
    const key=[phase,arm,task].join('-');
    keys.push(key);
    const row=read(path,key);
    const {elapsedMs,firstMs,sourceBytes,runtimePeakBytes,counters}=row;
    const {routeMacs,transportWaitMicros,poolPeakBytes,poolRetiredBytes}=counters;
    observations.push({phase,task,arm,elapsedMs,...firstMs!==undefined?{firstMs}:{},sourceBytes,
      runtimePeakBytes,routeMacs,transportWaitMicros,poolPeakBytes,poolRetiredBytes,
      ...arm==='candidate'?{early:charge(row)}:{}});
  }
  for(const k of keys)assert.deepEqual(published(path+'/'+k+'.json'),read(path,k),k);
  const receipt=await verify(path,'check',platform);
  const {selected,gate,results}=read(path,'decision');
  const {worker,base,wasm}=read(path,'owner');
  assert.deepEqual(selected,gate.eligible?worker:base);
  assert.equal(wasm,platform.readerJoin.selected);
  return {...platform,transportCredit:{receipt,selected:selected.workerSha256,wasm,
    eligible:gate.eligible,failed:gate.missing,means:results.combined.endpoints,observations}};
}
if(import.meta.main){
  const {transportCredit}=await qualify(file=>JSON.parse(readFileSync(file)));
  console.log(JSON.stringify(transportCredit,null,2));
}
