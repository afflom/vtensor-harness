// An exact frontier has already been acquired. Only a strict extension
// of that same granted input can also advance it without a rewind.
// Ordering is advisory. The worker still verifies every physical use.
export function successorOf(wave,prior){
  const live=prior?.frontier;
  const anchor=wave.first(live);
  if(!live||!anchor||anchor.key===live||wave.order.size===1)return anchor;
  const source=prior.tokens;
  if(!Array.isArray(source)||!source.length)return anchor;
  for(const entry of wave.order){
    if(!entry.key||entry.owner!==prior.owner||
       entry.job.operands.head.key!==prior.operands.head.key)continue;
    const target=entry.request.prompt;
    if(!Array.isArray(target)||target.length<=source.length)continue;
    let i=0;
    while(i<source.length&&Number.isSafeInteger(source[i])&&source[i]===target[i])++i;
    if(i===source.length)return wave.first(entry.key);
  }
  return anchor;
}
