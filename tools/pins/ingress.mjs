// A transaction over one disclosed gather. Private destinations are charged
// before I/O, written in completion order and published in coordinate order.
// Both stages use the same offer. No borrowed byte view survives a callback.
export function ingress({prepare,claim,heap,discard,abandon,retire},costs){
  const grants=new Map();
  function valid(test){
    if(!test)throw Error('Invalid operand placement');
  }
  function reserve(keys,stride){
    valid(!grants.size&&keys.size);
    const slots=prepare(keys.size,stride);
    try{
      for(const key of keys){
        const ptr=slots.at(-1);
        // The eviction callback retains just the committed disposition.
        // In particular it must not retain this gather's other sources.
        const state={};
        const offer=claim(stride,()=>({restore:state.restore,write:0}),owner=>{
          state.remove();
          retire(owner);
        },ptr,true);
        slots.pop();
        grants.set(key,{ptr,offer,state});
        costs.operandReservedBytes+=stride;
      }
    }finally{
      for(const ptr of slots)abandon(ptr);
    }
  }
  function place(key,bytes){
    const grant=grants.get(key);
    valid(grant&&!grant.ready);
    const {offer,ptr}=grant;
    const dst=heap();
    valid(offer.pinned&&offer.block.offer===offer&&offer.block.ptr===ptr&&
      bytes instanceof Uint8Array&&bytes.byteLength===offer.bytes&&ptr+offer.bytes<=dst.byteLength);
    const start=performance.now();
    dst.set(bytes,ptr);
    grant.micros=Math.ceil((performance.now()-start)*1000);
    grant.ready=true;
    costs.operandPlaceMicros+=grant.micros;
    costs.operandPlacedBytes+=offer.bytes;
    return grant;
  }
  function install(src,restore,remove,key){
    const grant=grants.get(key);
    valid(grant&&Number.isSafeInteger(restore)&&restore>=0);
    // Expert placement already lies inside the measured materialization
    // interval. A transferred row is installed here, after that interval.
    const staged=grant.ready;
    if(staged)valid(src===grant);
    else place(key,src);
    const {ptr,offer,state}=grant;
    state.restore=restore+(staged?0:grant.micros);
    state.remove=remove;
    grants.delete(key);
    costs.operandCommittedBytes+=offer.bytes;
    if(staged)costs.operandEarlyBytes+=offer.bytes;
    return {ptr,offer};
  }
  function finish(){
    for(const {offer} of grants.values()){
      discard(offer);
      costs.operandAbandonedBytes+=offer.bytes;
    }
    grants.clear();
  }
  return {reserve,place,install,finish,complete:()=>valid(!grants.size)};
}
