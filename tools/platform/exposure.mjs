// A claim addresses exclusive intervals from a verified graph-cost review.
// Two effects that touch the same interval do not buy its elapsed time twice.
// This is observed scope under fixed other costs, never a latency prediction.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {elapsed} from '../../prism/obligations/elapsed.mjs';

export function exposure({result,costs},effects){
  assert.match(result,/^blake3:[0-9a-f]{64}$/);
  assert(Object.keys(costs).length&&effects.length);
  const domain=new Map();
  for(const site of effects){
    assert.deepEqual(Object.keys(site).sort(),['component','name']);
    assert(typeof site.name==='string'&&typeof site.component==='string');
    domain.set(identity(site),site);
  }
  const sites=[...domain].sort(([a],[b])=>a<b?-1:a>b?1:0);
  const slots=sites.map((_,i)=>'interval'+i);
  const {plan,partition}=elapsed({graph:Object.fromEntries(slots.map(slot=>[slot,{}]))});
  const phases={},seen=new Set();
  for(const [key,phase] of Object.entries(costs)){
    const {total,other,components}=phase;
    const valid=n=>Number.isSafeInteger(n)&&n>=0;
    assert(valid(total)&&valid(other));
    let accounted=other;
    const measured=new Map();
    for(const [component,entries] of Object.entries(components)){
      let us=0;
      for(const [name,duration] of Object.entries(entries)){
        assert(valid(duration));
        us+=duration;
        const id=identity({component,name});
        measured.set(id,duration);
        seen.add(id);
      }
      assert.equal(us,phase[component]);
      accounted+=us;
    }
    assert.equal(accounted,total);
    // The verified partition omits zero-duration entries. A missing site
    // in every phase has no evidence and cannot support a claim.
    const operand={graph:total};
    for(const [i,[id]] of sites.entries())operand[slots[i]]=measured.get(id)??0;
    const {graph}=partition(operand);
    phases[key]={totalUs:total,coveredUs:total-graph,otherUs:graph};
  }
  for(const [id,site] of sites)assert(seen.has(id),'Unobserved interval '+JSON.stringify(site));
  return {reference:result,operation:plan.key,sites:sites.map(([,s])=>s),phases};
}
