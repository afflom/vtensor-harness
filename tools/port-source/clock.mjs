// Split the last verified leaf at the actual join. Its tail spans from
// the penultimate settlement to completion, never the sum of lane times.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
const prior=new URL('../critical/clock.mjs?source-relation',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==prior.href)return r;
  let s=Buffer.from(r.source).toString();
  s=replace(s,"['Ahead','ResidentProof'","['FirstSource','JoinedSource','RevisitedSource','ResidentProof'");
  s=replace(s,"kind=spans.get(key).verified?'Ahead':","kind=verifiedLeaf.origin??(");
  s=replace(s,"verifiedLeaf.bytes?'Owner':'Peer';","verifiedLeaf.bytes?'Owner':'Peer');");
  s=replace(s,"if(projected){",`if(projected){
    change('if(transfer){','if(transfer){stats.demandLeaves++;');`);
  return {...r,source:s};
}});
export const {clocks,labels,instrument,transport}=await import(prior).finally(()=>hook.deregister());
