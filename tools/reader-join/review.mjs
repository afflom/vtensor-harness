// Admit the most recent complete trial into the next proposal review.
// An owner clock cannot separate worker skew from physical reads or arithmetic.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify as previous} from '../scoped-operand/review.mjs';
import {agreement,verify} from './verify.mjs';
import {read} from '../headers/verify.mjs';
import {exposure} from '../platform/exposure.mjs';
import {path} from './admit.mjs';
const {phases,tasks}=await import('../proof-owner/protocol.mjs');

export async function qualify(published){
  const platform=await previous(published);
  const keys=['proposal','admission','permission','publication','witness','owner','protocol',
    'grant','decision','equivalence',...['gap','damage','lifecycle'].map(t=>'check-candidate-'+t)];
  for(const [phase,arms] of Object.entries(phases))for(const arm of arms)for(const task of tasks)
    keys.push([phase,arm,task].join('-'));
  for(const k of keys)assert.deepEqual(published(path+'/'+k+'.json'),read(path,k),k);
  const observations=[];
  for(const [phase,arms] of Object.entries(phases))for(const task of tasks)for(const arm of arms){
    const {elapsedMs,sourceBytes,runtimePeakBytes,counters}=read(path,[phase,arm,task].join('-'));
    const {routeMacs,transportWaitMicros,poolRetiredBytes,poolPeakBytes}=counters;
    observations.push({phase,task,arm,elapsedMs,sourceBytes,runtimePeakBytes,routeMacs,
      transportWaitMicros,poolRetiredBytes,poolPeakBytes});
  }
  const receipt=await verify(path,'check',platform);
  const {selected,gate,results}=read(path,'decision');
  const sample=read(path,'witness'),provider=read(path,'owner');
  const demand=agreement(read(path,'publication'),sample,provider);
  const base=platform.scopedTrial.selected;
  assert.equal(selected,gate.eligible?provider.wasm:base);
  const intervals=exposure(platform.diagnostic,
    ['dispatch','gather'].map(component=>({component,name:'MUL_MAT_ID'})));
  return {...platform,readerJoin:{receipt,base,candidate:provider.wasm,selected,eligible:gate.eligible,
    failed:gate.missing,means:results.combined.endpoints,demand,intervals,observations}};
}
if(import.meta.main){
  const {readerJoin}=await qualify(f=>JSON.parse(readFileSync(f)));
  console.log(JSON.stringify(readerJoin,null,2));
}
