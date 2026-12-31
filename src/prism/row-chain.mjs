// Resolve the minimum disclosed predecessor of the selected successor.
// A shorter sibling is not a prerequisite. Compare actual coordinates
// along the selected path, including the binding of the raw prompt.
export function chainHead(wave,prior,successor){
  const anchor=successor(wave,prior);
  if(!anchor?.key||!prior?.frontier||anchor.key===prior.frontier||wave.order.size===1)return anchor;
  const source=prior.tokens;
  const target=anchor.request.prompt;
  if(!Array.isArray(source)||!source.length||!Array.isArray(target)||target.length<=source.length||
     anchor.owner!==prior.owner||anchor.job.operands.head.key!==prior.operands.head.key)return anchor;
  for(let i=0;i<source.length;i++){
    if(!Number.isSafeInteger(source[i])||source[i]!==target[i])return anchor;
  }
  let head=anchor;
  for(const entry of wave.order){
    if(!entry.key||entry.owner!==anchor.owner||entry.job.operands.head.key!==anchor.job.operands.head.key)continue;
    const tokens=entry.request.prompt;
    if(!Array.isArray(tokens)||tokens.length<=source.length||tokens.length>=head.request.prompt.length)continue;
    // A writer cannot promise to leave this position live for its child.
    if(entry.job.units!==1)continue;
    let i=0;
    while(i<tokens.length&&Number.isSafeInteger(tokens[i])&&tokens[i]===target[i])++i;
    if(i===tokens.length)head=entry;
  }
  return head;
}
