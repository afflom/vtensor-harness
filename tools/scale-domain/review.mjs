import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify as previous,traversals} from '../packed-order/review.mjs';
import {path} from './admit.mjs';
import {read} from '../headers/verify.mjs';
import {eligible,evidence} from './selection.mjs';
import {exposure} from '../platform/exposure.mjs';
const {realize,verify}=await import('./verify.mjs');
const {trials,checks}=await import('../platform/numerical-trial.mjs');

// The observer partitions by dispatch family. Charge its whole interval
// once, even when several matrices use it. This is a historical scope for
// investigation, never a speed prediction or permission to dispatch.
export function scope(diagnostic,sites,reference,sweep){
  const groups=Object.groupBy(reference.records,record=>record.suffix);
  const bindings=new Map(sites.map(site=>['prism_'+site.name.split('/').at(-1).toLowerCase(),site]));
  assert.equal(sites.length,bindings.size);
  assert.deepEqual([...bindings.keys()].sort(),Object.keys(groups).sort());
  const observations=new Map(sweep.records.map(record=>[record.leaf,record.groups[0]]));
  const selected=[];
  const families=Object.entries(groups).map(([name,rows])=>{
    const site=bindings.get(name);
    const wins=rows.filter(({leaf,digest,times})=>{
      const repeated=observations.get(leaf);
      assert.equal(repeated.digest,digest);
      return [times,repeated.clocks].every(pair=>eligible(pair)[1].eligible);
    }).length;
    if(wins===rows.length)selected.push(site);
    return {name,wins,matrices:rows.length,phases:exposure(diagnostic,[site]).phases};
  });
  return {families,common:selected.length?exposure(diagnostic,selected):null};
}

export async function qualify(published){
  const platform=await previous(published);
  for(const k of ['proposal','admission','permission','grant','program','oracle','linked','rows',
    'owner','protocol','decision','equivalence','meter','challenge','outlined','width-plan','widths','width-evidence',...trials,...checks])
    assert.deepEqual(published(path+'/'+k+'.json'),read(path,k),k);
  const receipt=await verify(path,'check',platform);
  const {owner,witness}=realize(path);
  const incidence=await evidence(path,'check');
  const {base,wasm,worker}=owner;
  assert.equal(base,platform.packedOrder.selected);
  assert.equal(worker.workerSha256,platform.transportCredit.selected);
  const {gate,results,selected}=read(path,'decision');
  assert.equal(selected,gate.eligible?wasm:base);
  const {proof,sweep,execution,coverage,cost}=witness;
  const intervals=platform.packedOrder.intervals;
  const singleton=scope(platform.diagnostic,intervals.sites,execution,read(path,'widths'));
  const observations=trials.map(id=>{
    const {sourceBytes,runtimePeakBytes,transportPeakBytes,counters,elapsedMs,firstMs,wallMs}=read(path,id);
    const {routeMacs,transportWaitMicros,poolPeakBytes,poolRetiredBytes}=counters;
    return {id,elapsedMs,firstMs,wallMs,sourceBytes,runtimePeakBytes,transportPeakBytes,
      routeMacs,transportWaitMicros,poolPeakBytes,poolRetiredBytes};
  });
  return {...platform,scaleDomain:{receipt,incidence,base,wasm,selected,law:proof.law,sweep,coverage,
    intervals,singleton,isolated:traversals(execution),cost,challenge:witness.challenge,observations,
    eligible:gate.eligible,failed:gate.missing,means:results.combined.endpoints}};
}
if(import.meta.main){
  const {scaleDomain}=await qualify(f=>JSON.parse(readFileSync(f)));
  console.log(JSON.stringify(scaleDomain,null,2));
}
