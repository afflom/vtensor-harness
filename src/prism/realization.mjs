// An API can expose operations without being admitted for generation.
// Resolve the requested graph, its advertised operation and the stakeholder
// grant together. A runtime name by itself confers no capabilities.
import graph from '../../prism/harness-model.json' with {type:'json'};

export function sequenceCapability(provider) {
  const {api,authorization,desiredState:{execution}}=graph.facets;
  const matches=Object.entries(api).filter(([target,binding])=>
    typeof provider==='string' && provider && execution[target+'Graph']===provider &&
    Array.isArray(binding?.contracts) && binding.contracts.length===Object.keys(graph.facets).length &&
    binding.operations?.includes('generate') &&
    authorization[target+'Grants']?.some(g=>g.subject==='machineStakeholder' && g.resource==='generate'));
  if (matches.length!==1) throw Error('Unknown execution provider');
  const [[target,{uri}]]=matches;
  return Object.freeze({target,uri,provider,operation:'generate'});
}
