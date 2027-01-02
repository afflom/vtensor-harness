// Decompose traffic by the source and proof identities reported on the
// same request. Inputs must come from a fresh reader with no prior proofs.
import {support,lowerSupport} from './support.mjs';

export function traffic(){
  const inputs={sourceBytes:'bytes',localBytes:'bytes',localUniqueBytes:'bytes',
    transportProducts:'visits',leafReads:'visits',proofJobs:'visits',localAddressHits:'visits'};
  const diff=type=>({args:[type,type],result:type,pure:true});
  const expressions={
    outsideExperts:['byteDifference','sourceBytes','localBytes'],
    rereadBytes:['byteDifference','localBytes','localUniqueBytes'],
    held:['visitDifference','transportProducts','leafReads'],
    rereads:['visitDifference','leafReads','proofJobs'],
    initialReads:['visitDifference','leafReads','localAddressHits']
  };
  const roots=Object.keys(expressions);
  const plan=support({inputs,operators:{byteDifference:diff('bytes'),visitDifference:diff('visits')},
    expressions,roots});
  const difference=(a,b)=>a+'-'+b;
  const args=Object.keys(inputs);
  const {lines,outputs}=lowerSupport(plan,args,{byteDifference:difference,visitDifference:difference});
  const evaluate=Function(...args,lines.join('')+'return ['+outputs+'];');
  return {key:plan.key,resolve(receipt){
    const values=args.map(k=>receipt[k]);
    const valid=v=>Number.isSafeInteger(v)&&v>=0;
    if(!values.every(valid))throw Error('Missing traffic evidence');
    const result=evaluate(...values);
    if(!result.every(valid))throw Error('Negative demand');
    const out=Object.fromEntries(roots.map((k,i)=>[k,result[i]]));
    if(out.initialReads!==receipt.proofJobs||out.rereads!==receipt.localAddressHits||
       (out.rereads===0)!==(out.rereadBytes===0))throw Error('Invalid first-encounter evidence');
    return out;
  }};
}
