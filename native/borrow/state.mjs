// Only the serialized state namespace uses this representative. Package,
// activation, code and OTel identities always describe the actual executable.
export function stateEntries(entries,schedule){
  const {borrow,routed,previousProvider}=schedule;
  const {state}=borrow;
  const matches=entries.filter(e=>e.path===state.path);
  if(matches.length!==1||matches[0].kappa!==routed.backend||
     routed.backend!==state.consumer||state.source!==previousProvider||
     state.proof!==borrow.output||!state.representative||!state.evidence)
    throw Error('Unverified continuation representation');
  return entries.map(e=>[e.path,e===matches[0]?state.representative:e.kappa]);
}
