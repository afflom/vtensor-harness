import {receipt,receiptBytes,state} from './shared.mjs';

// A future write is a charged, private offer. The next descriptor may
// acquire it only after exact matching and the writer's release fence.
export function future({heap,purchase,claim,discard,abandon,metadata,drop},grants,costs){
  const pending=new Map();
  function advance(key,size){
    if(pending.has(key)||grants.has(key))throw Error('Duplicate write authority');
    const ptr=purchase(size,receiptBytes);
    if(ptr===undefined)return;
    let offer,control;
    try{
      const target=heap().subarray(ptr,ptr+size);
      if(!ptr||target.byteLength!==size||!(target.buffer instanceof SharedArrayBuffer))
        throw Error('Unbound preparation span');
      const lifetime={};
      offer=claim(ptr,size,lifetime);
      offer.preparing=true;
      control=metadata(receiptBytes);
      const signal=receipt();
      const grant={ptr,offer,state:lifetime,target,signal,control};
      pending.set(key,grant);
      costs.operandReservedBytes+=size;
      return grant;
    }catch(error){
      if(control)drop(control);
      if(offer)discard(offer);else abandon(ptr);
      throw error;
    }
  }
  function release(key,accepted){
    const g=pending.get(key);
    if(!g)throw Error('Missing preparation');
    const status=Atomics.load(g.signal,0);
    if(![state.ready,state.drained,state.failed].includes(status)||accepted&&status!==state.ready)
      throw Error('Live preparation writer');
    pending.delete(key);
    drop(g.control);
    delete g.control;
    delete g.signal;
    g.offer.preparing=false;
    if(accepted)grants.set(key,g);
    else{
      discard(g.offer);
      costs.operandAbandonedBytes+=g.offer.bytes;
    }
  }
  return {advance,release};
}
