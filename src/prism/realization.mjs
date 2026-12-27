// Generation is an application operation. Its executable dependency closure
// and authority are checked once per binding, never in a tensor inner loop.
import graph from '../../prism/harness-model.json' with {type:'json'};
import {admitIntent,compileIntent,capabilityGuest} from './intent.mjs';

export function bindRealizations(model) {
  const {api,authorization,desiredState:{execution}}=model.facets;
  const {program,inputs,prior,guest,operation}=execution.computation;
  if (capabilityGuest.modelKappa!==guest)throw Error('Unbound capability guest');
  const intent=compileIntent(program,inputs,prior);
  const providers=new Map();
  for(const [target,binding] of Object.entries(api)) {
    const provider=execution[target+'Graph'];
    if(!provider||!binding.operations?.includes(operation))continue;
    if(typeof provider!=='string'||providers.has(provider)||!Array.isArray(binding.contracts)||
        binding.contracts.length!==Object.keys(model.facets).length)throw Error('Invalid computational provider');
    const grants=authorization[target+'Grants']?.filter(g=>
      g.subject==='machineStakeholder' && g.resource===operation);
    if(grants?.length!==1)throw Error('Missing computational authority');
    const admission=admitIntent(intent,binding.capabilities,grants[0].capabilities);
    providers.set(provider,Object.freeze({target,uri:binding.uri,provider,operation,
      program:intent.key,admission,guest}));
  }
  return provider=>{
    const capability=providers.get(provider);
    if(!capability)throw Error('Unknown execution provider');
    return capability;
  };
}
export const sequenceCapability=bindRealizations(graph);
