// An offline certificate for a *disclosed* sequence, never a live forecast.
// A retained byte saves one acquisition at the next visit. The two endpoint
// gathers already charge the requested view. Only intervening gathers
// need capacity for the idle copy.
import {support,lowerSupport} from './support.mjs';

export function room(){
  const inputs={pool:'bytes',other:'bytes',required:'bytes'};
  const operators={remove:{args:['bytes','bytes'],result:'bytes',pure:true}};
  const expressions={available:['remove','pool','other'],spare:['remove','available','required']};
  const plan=support({inputs,operators,expressions,roots:['spare']});
  const {lines,outputs}=lowerSupport(plan,Object.keys(inputs),{remove:(a,b)=>a+'-'+b});
  return {key:plan.key,resolve:Function(...Object.keys(inputs),lines.join('')+'return '+outputs[0]+';')};
}
