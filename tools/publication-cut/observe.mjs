// One clock belongs to the numerical owner. A digest completion ticket
// establishes ordering only. Neither a ticket nor an offset proves bytes.
export function observe(stats,spans,cut,begin,stride,classify,account,zeros){
  const ordinals=new Set();
  let completed=0;
  for(const span of spans.values()){
    const {advanced,proof,verified,accepted}=span;
    const issued=!!advanced,peer=issued&&!!verified,witness=!!proof;
    const ordinal=verified?.ordinal;
    if(peer){
      if(!Number.isSafeInteger(ordinal)||ordinal<0||ordinals.has(ordinal))
        throw Error('Invalid publication ordinal');
      ordinals.add(ordinal);
    }else if(ordinal!==undefined)throw Error('Unexpected publication ordinal');
    const computed=peer&&ordinal<cut;
    if(computed)completed++;
    const name=classify(issued,witness,peer,computed);
    if(!name||!Number.isFinite(accepted)||accepted<begin)throw Error('Invalid publication evidence');
    stats['cut_'+name+'_jobs']++;
    stats['cut_'+name+'_bytes']+=stride;
    zeros[name]=Math.max(zeros[name],Math.round((accepted-begin)*1000));
  }
  if(completed!==cut||[...ordinals].some(id=>id>=ordinals.size))
    throw Error('Incomplete publication frontier');
  stats.cut_groups++;
  account(zeros,stats);
}
