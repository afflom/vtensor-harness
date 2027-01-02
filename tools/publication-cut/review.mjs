import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify as previous} from '../activation-join/review.mjs';
import {read} from '../headers/verify.mjs';
import {path} from './admit.mjs';
import {elapsed} from '../../prism/obligations/elapsed.mjs';
const {verify}=await import('./verify.mjs');

const shared=elapsed({concurrent:{left:{},right:{}}});
export function competing({spanUs,exposure}){
  // If one branch ended at a and the other at b, eliminating only one
  // exposes max(a,b)-b or max(a,b)-a. Their common interval is min(a,b).
  // This partition also holds when aggregated over disjoint barriers.
  const axes=Object.keys(exposure).filter(k=>k.endsWith('Yes')).map(k=>k.slice(0,-3));
  return Object.fromEntries(axes.map(k=>[k,shared.partition({concurrent:spanUs,
    left:exposure[k+'Yes'],right:exposure[k+'No']})]));
}
export async function qualify(published){
  const platform=await previous(published);
  const files=['proposal','admission','permission','grant','owner','protocol','damage','gap','lifecycle',
    'prefill','stream','equivalence','decision'];
  for(const key of files)assert.deepEqual(published(path+'/'+key+'.json'),read(path,key),key);
  const receipt=await verify(path,'check',platform);
  const {selected,diagnostic,costs,wasm}=read(path,'decision');
  assert.equal(selected.workerSha256,platform.transportCredit.selected);
  assert.notEqual(diagnostic.workerSha256,selected.workerSha256);
  const intervals=Object.fromEntries(Object.entries(costs).map(([name,record])=>[name,{
    ...record,overlapUs:competing(record)
  }]));
  const observations=['prefill','stream'].map(key=>{
    const {before,after,sourceBytes,runtimePeakBytes,transportPeakBytes,counters}=read(path,key);
    const {poolPeakBytes,poolCapacityBytes,operandPins,operandDrains,proofLanes}=counters;
    return {key,before,after,sourceBytes,runtimePeakBytes,transportPeakBytes,poolPeakBytes,poolCapacityBytes,
      operandPins,operandDrains,proofLanes};
  });
  return {...platform,publicationCut:{selected,diagnostic,receipt,wasm,law:shared.plan.key,intervals,observations}};
}
if(import.meta.main){
  const {publicationCut}=await qualify(f=>JSON.parse(readFileSync(f)));
  console.log(JSON.stringify(publicationCut,null,2));
}
