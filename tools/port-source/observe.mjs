import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {verifySample as verifyPrior,partition} from '../settle/observe.mjs';

// Run exactly the existing two-clock comparator with the actual predecessor.
// The preceding witness and its original comparisons remain unmodified.
const comparison=new URL('../critical/observe.mjs?port-source',import.meta.url);
const hook=registerHooks({resolve(key,ctx,next){
  if(ctx.parentURL===comparison.href&&key==='../../prism/joins/lifecycle.json')
    return next('../../prism/settle/lifecycle.json',ctx);
  return next(key,ctx);
}});
const {evaluate:compare}=await import(comparison).finally(()=>hook.deregister());

export function accounting(p){
  const {views}=partition(p);
  const {sourceBinds:bound,sourceJoins:joined}=p;
  assert([bound,joined].every(n=>Number.isSafeInteger(n)&&n>=0));
  assert.equal(bound+joined,views.early+views.late);
  assert.equal(bound+joined,p.peerViews);
  return {bound,joined,readBytes:p.peerViewBytes,reads:p.peerViews};
}
export function verifySample(sample){
  verifyPrior(sample);
  for(const r of Object.values(sample.runs))accounting(r.pins);
}
export function evaluate(sample,rows){
  verifySample(sample);
  const result=compare(sample,rows);
  const handles={},exposure={};
  for(const [name,launches] of Object.entries(rows)){
    assert.equal(new Set(launches.map(r=>identity(r))).size,launches.length,'Duplicate launch');
    handles[name]=launches.map(r=>{
      const p=r.pins;
      partition(p);
      if(r.worker.workerSha256===result.candidate){
        const stats=accounting(p);
        assert(!stats.joined||stats.bound,'Fresh launch joined before binding');
        return stats;
      }
      assert.equal(p.sourceBinds,undefined);
      assert.equal(p.sourceJoins,undefined);
      return {bound:p.peerViews,joined:0,readBytes:p.peerViewBytes,reads:p.peerViews};
    });
    // Clock improvements in launches that never exercised the rewrite
    // cannot establish a source-join benefit. Keep them in both clocks.
    const selected=handles[name].filter((_,i)=>launches[i].worker.workerSha256===result.candidate);
    exposure[name]={
      launches:selected.length,exercised:selected.filter(r=>r.joined>0).length,
      bound:selected.reduce((s,r)=>s+r.bound,0),joined:selected.reduce((s,r)=>s+r.joined,0),
      peerBytes:selected.reduce((s,r)=>s+r.readBytes,0)
    };
  }
  return {...result,handles,exposure};
}
export function experiment(dir){
  const read=name=>JSON.parse(readFileSync(join(dir,name+'.json')));
  const sample=read('lifecycle'),rows={generation:read('generation'),prefill:read('prefill')};
  return {sample,rows,selection:evaluate(sample,rows)};
}
if(import.meta.main)console.log(JSON.stringify(experiment(process.argv[2]).selection,null,2));
