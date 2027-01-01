// Both sides bind the same original request and the independently sealed
// dictionary descriptors. A Blob's current contents still require a proof.
export function manifest(name,offsets,frames){
  return {name,offsets,grants:frames.map(({authority,start,length,stride,retention,projection,seal})=>
    ({authority,start,length,stride,retention,projection,seal}))};
}
export function related(a,b){
  return !!a?.family&&a.family===b?.family&&a.consumers===b.consumers&&
    Number.isSafeInteger(a.consumers)&&Number.isSafeInteger(a.index)&&a.index>=0&&
    Number.isSafeInteger(b.index)&&b.index<a.consumers&&b.index>a.index&&
    !!a.operand?.definition&&a.operand.definition===b.operand?.definition&&
    Number.isSafeInteger(a.operand.units)&&a.operand.units>0&&a.operand.units===b.operand.units;
}
// The index belongs to this resolved Blob. Never consult other Blob
// generations, including shards with the same declared family.
export function family(tensor,spans,opened,allowed,related){
  if(!spans.includes(tensor)||opened.has(tensor))throw Error('Unbound family source');
  const siblings=spans.filter(t=>allowed(t.start>=0&&t.end-t.start===t.bytes,
    t.kind==='expert'&&!t.deferred&&!!t.leaf&&typeof t.pack==='function',
    related(tensor.projection,t.projection),t.projection?.index>tensor.projection?.index,!opened.has(t)));
  siblings.sort((a,b)=>a.projection.index-b.projection.index);
  return [tensor,...siblings];
}
export function admit(batch,name,offsets,base,stride,check,manifest,related){
  if(!Array.isArray(batch)||!batch.length||batch[0].start!==base||batch[0].stride!==stride||
    batch[0].binding!==check(manifest(name,offsets,batch)))throw Error('Unbound projection batch');
  const [first]=batch;
  for(const [i,g] of batch.entries()){
    if(!Number.isSafeInteger(g.start)||g.start<0||!Number.isSafeInteger(g.stride)||g.stride<=0||
       !Number.isSafeInteger(g.length)||g.length<=0||!Number.isSafeInteger(g.start+g.length)||
       !Number.isSafeInteger(g.retention)||g.retention<=0||g.retention!==first.retention||
       !Number.isSafeInteger(first.capacity)||g.stride*g.retention>first.capacity||
       g.authority!==first.authority+i||g.buffer!==g.table.buffer||
       g.table.byteOffset!==0||g.table.byteLength!==g.buffer.byteLength||
       (i&&!related(batch[i-1].projection,g.projection))||
       (batch.length>1&&g.length/g.stride!==first.projection.operand.units))
      throw Error('Invalid projection domain');
  }
  const sorted=batch.slice().sort((a,b)=>a.start-b.start);
  for(let i=1;i<sorted.length;i++)
    if(sorted[i].start<sorted[i-1].start+sorted[i-1].length)throw Error('Overlapping projection grants');
}
