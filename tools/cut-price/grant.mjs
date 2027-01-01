// The previous provider grants a proof port within a projection. Across
// projections it also requires a processor outside the numerical team.
// Every early proof occupies one port for one unresolved leaf.
import assert from 'node:assert/strict';
import {support,lowerSupport} from '../../prism/obligations/support.mjs';
const inputs={proofs:'leaves',idle:'ports',sibling:'relation',spare:'processors'};
const op=(result,...args)=>({args,result,pure:true});
export const grant=support({inputs,operators:{
  allowance:op('ports','relation','processors','ports'),
  intersection:op('jobs','leaves','ports','ports')
},expressions:{available:['allowance','sibling','spare','idle'],
  concurrent:['intersection','proofs','idle','available']},roots:['concurrent']});

// Inline pure scalar producers in their single consumer. The sole stateful
// measurement, idle ports, has already been captured by the caller.
export function expression(spare='spare'){
  const args=Object.keys(inputs).map(key=>key==='spare'?spare:key);
  const lowered=lowerSupport(grant,args,{
    allowance:(a,b,c)=>a+'?'+b+':'+c,
    intersection:(...xs)=>'Math.min('+xs.join(',')+')'
  });
  assert.equal(lowered.outputs.length,1);
  return lowered.lines.reduceRight((result,line)=>{
    const [,slot,expr]=line.match(/^let (s\d+)=(.*);$/);
    assert.equal(result.split(slot).length,2);
    return result.replace(slot,()=>expr);
  },lowered.outputs[0]);
}
