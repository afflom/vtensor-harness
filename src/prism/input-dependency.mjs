// The source is a live terminal read. A message relationship is sufficient
// to request a proof, never to grant reuse. The compared coordinates come
// from the same admitted tokenizer. Sampling and slot ownership stay local.
export function inputDependency(task,slot,reconsider,live){
  const parent=slot.read, child=task.row;
  if(!parent||!child?.project||parent.signal.aborted||task.signal.aborted)return false;
  const a=slot.context,b=task.context;
  if(a.owner!==b.owner||a.template!==b.template||a.messages.length>=b.messages.length||
    b.ancestor(a.messages.length)!==a.head.key)return false;
  const edges=task.edges??=new WeakMap();
  if(edges.has(slot))return edges.get(slot);
  // Only the matching consumer awaits the coordinate comparison. Later
  // capacity events cannot duplicate the proof or re-enter acquisition.
  edges.set(slot,true);
  const from=parent.project(),to=child.project();
  Promise.allSettled([from,to]).then(([source,target])=>{
    if(task.signal.aborted||!live())return;
    if(target.status==='rejected'){
      task.reject(target.reason);
      reconsider();
      return;
    }
    // A failed or withdrawn producer owns no valid dependency. It cannot
    // fail a separate authorized request or confer a right to its state.
    const prefix=source.status==='fulfilled'&&!parent.signal.aborted?source.value:null;
    const next=target.value;
    const n=prefix?.length;
    const positions=n>0&&n<next.length&&prefix.coordinate(n)===next.coordinate(n)?n:0;
    child.observe(positions);
    edges.set(slot,positions>0);
    if(!positions)reconsider();
  }).catch(error=>{if(live()){task.reject(error);reconsider();}});
  return true;
}
