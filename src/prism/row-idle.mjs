// A terminal row can outlive the last queued consumer. Recover its
// prefix from an authorized demand only during this scheduling decision.
// The numerical worker still decides what is physically consumable.
export function disclosedRow(wave,prior,coordinate){
  if(!prior?.frontier||prior.tokens||wave.order.size===1||
     wave.first(prior.frontier)?.key===prior.frontier)return prior;
  const n=prior.positions;
  if(!Number.isSafeInteger(n)||n<=0)return prior;
  for(const entry of wave.order){
    if(!entry.key||entry.owner!==prior.owner||
       entry.job.operands.head.key!==prior.operands.head.key)continue;
    const target=entry.request.prompt;
    if(!Array.isArray(target)||target.length<=n)continue;
    const tokens=target.slice(0,n);
    if(tokens.every(Number.isSafeInteger)&&coordinate(prior.operands,{prompt:tokens})===prior.frontier)
      return {...prior,tokens};
  }
  return prior;
}
