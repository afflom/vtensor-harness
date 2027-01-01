// The descriptor joins all leaf promises before issuing a numerical view.
// The control lifetime of an individual verified write ends at its own join.
export function frontierPlan(issued,pool,reserve,request){
  let running=0,started;
  function begin(){
    if(!running++)started=performance.now();
  }
  async function accept(item){
    const result=await item.inflight.accept();
    if(result.verified!==item.key||result.bytes!==item.inflight.grant.target||
       result.bytes.byteLength!==item.stride)throw Error('Invalid physical receipt');
    pool.resolveWrite(item.key,true);
    item.inflight=undefined;
    item.result=result;
    const stats=item.team.stats;
    stats.directAcceptedBytes+=item.stride;
    if(!--running)stats.directJoinMicros+=Math.round((performance.now()-started)*1000);
    return result;
  }
  async function bind(spans,stride,team){
    const pending=new Set();
    let unresolved=0;
    for(const [key,span] of spans){
      const item=issued.get(key);
      if(item?.inflight){
        if(item.stride!==stride||span.proof)throw Error('Conflicting leaf authority');
        begin();
      }else{
        pending.add(key);
        if(!span.proof)unresolved++;
      }
    }
    if(running&&pending.size){
      team.stats.mixedDescriptors++;
      if(!pool.fits(pending.size*stride)){
        // The overlap would displace additional residency. Start independent
        // reads under their existing credit while control reservations drain.
        team.stats.capacityJoins++;
        for(const key of pending)if(!issued.has(key)){
          const span=spans.get(key);
          span.read=request(span.blob);
        }
        const writes=[];
        for(const item of issued.values())if(item.inflight)writes.push(accept(item));
        const settled=await Promise.allSettled(writes);
        for(const r of settled)if(r.status==='rejected')throw r.reason;
        reserve(new Set(spans.keys()),stride);
        return unresolved;
      }
    }
    if(pending.size)reserve(pending,stride);
    // Keep the owner in the proof team. A pending read and an existing
    // witness both preclude a second read of the same leaf.
    for(const key of pending){
      if(unresolved<=1)break;
      const span=spans.get(key);
      if(issued.has(key)||span.proof)continue;
      const inflight=team.prepare(key,span.blob,pool,true);
      if(!inflight)break;
      issued.set(key,{key,relative:span.relative,stride,inflight,team,current:true});
      begin();
      unresolved--;
    }
    return unresolved;
  }
  return {bind,accept};
}
