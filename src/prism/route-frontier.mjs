// A disclosed relation authorizes coordinates, never bytes. Only an
// already-open source of the next consumer can supply the latter.
export function frontier(source,begin,stride,route,view,sources) {
  while(begin<route.length&&!route[begin])begin++;
  if(begin<route.length)return {source,begin,stride,sibling:false};
  if(!view)return;
  const {group,index}=view;
  if(group.units!==route.length||group.views.get(index)!==view||sources.get(view.tensor)!==source)
    throw Error('Unbound route incidence');
  const next=group.views.get(index+1);
  if(!next)return;
  const grant=sources.get(next.tensor);
  if(!grant)return;
  if(next.group!==group||next.index!==index+1||next.index>=group.consumers||
     grant.start!==next.base||grant.length!==route.length*next.stride||
     !Number.isSafeInteger(next.stride)||next.stride<=0||grant===source||
     grant.capacity!==source.capacity)
    throw Error('Incompatible projection grant');
  return {source:grant,begin:0,stride:next.stride,sibling:true};
}
