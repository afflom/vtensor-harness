// The publication clock must distinguish an early proof from a proof
// resolved on demand. Add one terminal class to the existing partition.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const prior=new URL('../critical/clock.mjs?settle',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==prior.href)return result;
  let source=Buffer.from(result.source).toString();
  const edit=(marker,replacement)=>{
    assert.equal(source.split(marker).length,2);
    source=source.replace(marker,()=>replacement);
  };
  edit("['Ahead','ResidentProof'","['Ahead','DemandPeer','ResidentProof'");
  edit("kind=spans.get(key).verified?", "kind=spans.get(key).demandPeer?'DemandPeer':spans.get(key).verified?");
  edit("if(projected){",`if(projected){
    change('if(transfer){','if(transfer){stats.demandLeaves++;span.demandPeer=true;');`);
  return {...result,source};
}});
export const {clocks,labels,instrument,transport}=await import(prior).finally(()=>hook.deregister());
