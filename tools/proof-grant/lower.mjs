import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import {plan} from '../critical/lower.mjs';
import {overlap} from '../../prism/obligations/overlap.mjs';
import contract from '../../prism/capabilities.json' with {type:'json'};
import emission from '../../prism/cut-price/emission.json' with {type:'json'};

const url=new URL('../settle/lower.mjs?proof-grant',import.meta.url);
const hook=registerHooks({load(file,ctx,next){
  const r=next(file,ctx);
  return file!==url.href?r:{...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const base=await import(url).finally(()=>hook.deregister());
import {derive as cuts} from '../cut-price/lower.mjs';
import {proofGrant,lowerGrant} from '../../prism/obligations/proof-grant.mjs';

const additions={
  'vtensor.proof.sibling_jobs':'siblingProofJobs',
  'vtensor.proof.sibling_bytes':'siblingProofBytes',
  'vtensor.proof.exposed_jobs':'exposedProofJobs',
  'vtensor.proof.exposed_bytes':'exposedProofBytes'
};
export const fields={...base.fields,...additions},extra={...base.extra,...additions};
export const {laneProgram}=base;
export function derive(evidence=emission){
  const {v,w}=evidence;
  const {guest}=bindLifecycle({...contract,validation:v,wasm:w});
  const mask=axes=>axes.reduce((n,i)=>n|2**i,0);
  const {independent,read,service,barrier}=overlap(plan.manifest,(xs,ys)=>{
    const delta=guest.kappa_eval(mask(xs),mask(ys));
    return xs.filter(i=>delta&2**i);
  });
  const options=cuts(evidence);
  assert.deepEqual(options.filter(x=>x.needsPort).map(x=>x.advance),[[read,service]]);
  assert(options.every(x=>x.remaining.includes(barrier)));
  const grant=proofGrant();
  return {domain:plan.key,independent,options,grant};
}

// Match only the unverified complement of the credit-backed job set.
// The count beyond spare CPU is a cost coordinate, never read credit.
export function dispatch(){
  let s=base.dispatch();
  const {grant}=derive();
  const {lines,outputs:[capacity,exposed]}=lowerGrant(grant,['proofs','team.available()','source.spare']);
  const before=s.indexOf('outstanding+=stride;'),issue=s.indexOf('for(const [key,i] of jobs)');
  assert(before>0&&issue>before&&s.includes('outstanding<credit'));
  assert(s.slice(before,issue).includes('if(!source.proofs.has(i*stride))proofs++;'));
  s=replace(s,'transportProducts:0','transportProducts:0,'+Object.values(additions).map(k=>k+':0').join(','));
  s=replace(s,`let parallel=Math.min(source.spare,team.available(),proofs);
    const scheduled=sibling;
    if(!scheduled)parallel=team.available();`,
    [...lines,'let parallel='+capacity+';','const scheduled=sibling;'].join('\n    '));
  s=replace(s,'jobs.size]}','jobs.size,source.spare,'+exposed+']}');
  return replace(s,'if(inflight)parallel--;',`if(inflight){
        if(sibling){
          stats.siblingProofJobs++;stats.siblingProofBytes+=stride;
          if(parallel<=${exposed}){
            stats.exposedProofJobs++;stats.exposedProofBytes+=stride;
          }
        }
        parallel--;
      }`);
}
export const prelude=format=>base.parent.bundle(format,{
  lower:base.lower,
  modules(b){
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:dispatch(),loader:'js'}));
  }
});
