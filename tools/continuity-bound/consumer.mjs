// Qualification of a closed graph only. Accept the real consumer's views
// after acquisition and before delivery. Never choose a view from history.
export function scope({groups,counts,sizes},discharge){
  const remaining=counts.slice(),bound=new Map(),live=new Map();
  let cursor=0;
  function require(ok){if(!ok)throw Error('Unbound temporal operand at gather '+cursor);}
  function visit(views,stride){
    const slots=groups[cursor++];
    require(slots?.length===views.length);
    const used=new Map();
    for(const [index,{payload,physical}] of views.entries()){
      const i=slots[index];
      require(stride===sizes[i]&&physical.stride===stride&&payload&&physical.offer.pinned);
      if(!bound.has(payload)){
        require(i===bound.size&&remaining[i]>0);
        bound.set(payload,i);
        live.set(i,physical);
      }
      require(bound.get(payload)===i);
      if(live.get(i)!==physical)throw Error('Live representation lost at gather '+cursor);
      used.set(i,(used.get(i)??0)+1);
    }
    const retiring=[];
    for(const [i,n] of used){
      const [left,last]=discharge(remaining[i],n);
      require(Number.isSafeInteger(left)&&left>=0);
      remaining[i]=left;
      if(last){retiring.push(live.get(i));live.delete(i);}
    }
    if(cursor===groups.length)require(!live.size&&bound.size===counts.length);
    return retiring;
  }
  return {visit};
}
