// Refine the authenticated fixed complement only. File coordinates are
// independent of host parallelism. The browser may schedule any ready part.
export function partition(ranges,transfer){
  if(!Number.isSafeInteger(transfer)||transfer<=0)throw Error('Invalid loader extent');
  let last=0;
  const parts=[];
  for(const [start,end] of ranges){
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<last||end<=start)
      throw Error('Invalid fixed interval');
    for(let p=start;p<end;){
      const q=p+Math.min(end-p,transfer);
      parts.push([p,q]);
      p=q;
    }
    last=end;
  }
  return parts;
}
