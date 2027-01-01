// Each matched, unverified leaf already holds read credit. The proof
// service owns private scratch per port. Spare processors affect the
// cost of occupying those ports, never their ownership.
import {support,lowerSupport} from './support.mjs';

export function proofGrant(){
  return support({
    inputs:{unverified:'leaves',idle:'ports',spare:'processors'},
    operators:{
      matchPorts:{args:['leaves','ports'],result:'jobs',pure:true},
      outsideSpare:{args:['jobs','processors'],result:'jobs',pure:true}
    },
    expressions:{
      admitted:['matchPorts','unverified','idle'],
      exposed:['outsideSpare','admitted','spare']
    },
    roots:['admitted','exposed']
  });
}
export function lowerGrant(plan,inputs){
  return lowerSupport(plan,inputs,{
    matchPorts:(n,p)=>'Math.min('+n+','+p+')',
    outsideSpare:(n,s)=>'Math.max(0,'+n+'-'+s+')'
  });
}
