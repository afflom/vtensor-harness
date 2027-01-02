// Bind the application offline closure to existing immutable references.
// A resource already disclosed by the document or the numerical release
// has a native HTTP representation. The remainder needs one transport per
// distinct content identity, with independent path and type observations.
import {support,lowerSupport} from './support.mjs';

export function realization(){
  const inputs={immutable:'fact',document:'fact',numerical:'fact',known:'fact'};
  const operators={
    either:{args:['fact','fact'],result:'fact',pure:true},
    both:{args:['fact','fact'],result:'fact',pure:true},
    negate:{args:['fact'],result:'fact',pure:true}
  };
  const expressions={reference:['either','document','numerical'],
    direct:['both','immutable','reference'],unresolved:['negate','direct'],
    novel:['negate','known'],supply:['both','unresolved','novel']};
  const plan=support({inputs,operators,expressions,roots:['direct','supply']});
  const {lines,outputs}=lowerSupport(plan,Object.keys(inputs),{
    either:(a,b)=>a+'||'+b,both:(a,b)=>a+'&&'+b,negate:a=>'!'+a
  });
  return {key:plan.key,choose:Function(...Object.keys(inputs),lines.join('')+'return ['+outputs+'];')};
}
