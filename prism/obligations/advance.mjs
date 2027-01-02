// A destination must fit independently of every pending numerical reader.
// A reclamation is admissible only from a completed extent already selected
// by the provider's ordinary, zero-obligation placement relation.
import {support,lowerSupport} from './support.mjs';

export function advance(destination){
  const inputs={budget:'fact',vacant:'fact',growth:'fact',selected:'fact',complete:'fact',
    equal:'fact',unlocked:'fact',unneeded:'fact'};
  const approval=support({inputs,operators:{
    both:{args:['fact','fact'],result:'fact',pure:true},
    either:{args:['fact','fact'],result:'fact',pure:true}
  },expressions:{
    interval:['either','vacant','growth'],free:['both','budget','interval'],
    prior:['both','selected','complete'],disjoint:['both','equal','unlocked'],
    reusable:['both','prior','disjoint'],replace:['both','reusable','unneeded'],
    lease:['either','free','replace']
  },roots:['lease']});
  const {lines,outputs}=lowerSupport(approval,Object.keys(inputs),{
    both:(a,b)=>a+'&&'+b,either:(a,b)=>'('+a+'||'+b+')'
  });
  return {destination,selection:approval.key,
    expression:'('+Object.keys(inputs).join(',')+')=>{'+lines.join('')+'return '+outputs[0]+';}'};
}
