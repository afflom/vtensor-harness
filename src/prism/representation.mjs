// For a contiguous ordered domain serviced in the fewest possible
// calls, find the least simultaneous extent. Larger spans on the
// same plateau add neither coverage nor fewer synchronizations.
export function extentFor(total,limit){
  if(!Number.isSafeInteger(total)||total<=0||!Number.isSafeInteger(limit)||limit<=0)
    throw Error('Invalid execution domain');
  return Math.ceil(total/Math.ceil(total/limit));
}

// A partial score row saves two evaluations per retained element.
// Once complete rows fit, the number of traversal pairs determines work.
export function attentionPlan({count,heads},available){
  if(!Number.isSafeInteger(available)||available<0||!Number.isSafeInteger(count)||count<=0||
     !Number.isSafeInteger(heads)||heads<=0)throw Error('Invalid attention domain');
  const rows=Math.floor(available/count);
  const batch=rows?extentFor(heads,rows):0;
  const words=batch?batch*count:available;
  return {batch,words,free:available-words};
}
