import {bind} from '../../prism/obligations/instance.mjs';

// Only observations are cached. A decision is never a durable permission.
// Construct this once in the worker, before accepting a physical address.
export function guest(record,bytes,expected){
  const resolve=bind(record,bytes,expected);
  const {uses:[use],views:[view]}=record.manifest;
  const states=new Map();
  return (permit,ready,verified,held)=>{
    const input=[permit&&use.permit,verified&&view.verified,held&&use.held];
    if(ready)input.push(...use.dependencies);
    const known=input.filter(Boolean);
    // The key is the complete evidence bitset of the compiled incidence.
    const key=known.reduce((n,x)=>n+2**record.manifest.facts.indexOf(x),0);
    let outputs=states.get(key);
    if(!outputs){
      outputs=Object.freeze(Object.fromEntries(resolve(known).map(({op})=>[op,true])));
      states.set(key,outputs);
    }
    return outputs;
  };
}

export function ownership(resolve,pool){
  const published=new WeakMap(),held=new Map();
  const costs={operandRequests:0,operandPrepares:0,operandAcquires:0,operandPins:0,
    operandShares:0,operandDrains:0,operandPinnedBytes:0,operandDrainedBytes:0};
  let active,failed;
  function check(ok){
    if(!ok)throw Error('Invalid browser operand lease');
  }
  // Unpublished placement is a transaction. A second invocation cannot
  // release a placement or race an asynchronous Blob read.
  pool.fence({
    barrier(){check(!active);},
    release(offer){check(!held.has(offer));},
    vacate(ptr){for(const offer of held.keys())check(offer.block.ptr!==ptr);}
  });
  function publish(p,offer,payload){
    check(offer.immutable&&offer.pinned&&offer.block.offer===offer&&offer.block.ptr===p.ptr);
    check(!published.has(offer));
    published.set(offer,{p,payload,rank:!!p.sealed});
  }
  function promote(p,previous){
    const prior=published.get(previous);
    check(prior?.p===p&&!prior.rank&&p.sealed&&!held.has(previous));
    publish(p,p.offer,prior.payload);
    published.delete(previous);
  }
  function demand(tensor,selected){
    check(active&&!active.tensor&&tensor&&selected.size);
    active.tensor=tensor;
    active.selected=selected;
    for(const entry of selected.values()){
      const decision=resolve(!failed,!!tensor,!!entry,false);
      check(decision.demanded);
      costs.operandRequests++;
      if(!entry){
        check(decision.prepare);
        costs.operandPrepares++;
      }
    }
  }
  // This is the sole publication boundary for numerical input pointers.
  // Mutable rank destinations are writer-owned until the existing complete
  // row witness promotes them after the read join.
  function acquire(tensor,selected,offsets,heap,dest,length){
    check(active?.tensor===tensor&&selected===active.selected&&!held.size);
    const first=new Map();
    for(const off of offsets){
      const entry=selected.get(off),p=entry.physical,offer=p.offer,b=offer.block;
      const proof=published.get(offer);
      const bound=proof?.p===p&&proof.payload===entry.payload&&proof.rank===!!p.sealed;
      const owned=offer.pinned&&offer.immutable&&b.offer===offer&&b.ptr===p.ptr&&b.size===offer.bytes;
      check(owned&&b.ptr>0&&b.ptr+b.size<=heap.byteLength);
      check(b.ptr>=dest+length||b.ptr+b.size<=dest);
      const result=resolve(!failed,bound,owned,false);
      check(result.acquire);
      costs.operandAcquires++;
      if(first.has(offer))costs.operandShares++;
      else first.set(offer,proof);
    }
    check(first.size);
    for(const [offer,proof] of first){
      check(resolve(!failed,true,true,true).pinned);
      held.set(offer,proof);
      costs.operandPins++;
      costs.operandPinnedBytes+=offer.bytes;
    }
    // afterRead is LIFO. Register this join after rank destinations, so
    // consumers drain before the producer retires the encoded source.
    active.acquired=true;
  }
  function drain(){
    for(const [offer,proof] of held){
      check(offer.pinned&&offer.block.offer===offer&&published.get(offer)===proof);
      check(resolve(false,false,false,true).pinned);
      costs.operandDrains++;
      costs.operandDrainedBytes+=offer.bytes;
    }
    held.clear();
  }
  function run(gather){
    return async (...args)=>{
      check(!active&&!failed);
      pool.unlock();
      check(!held.size);
      active={};
      try{
        await gather(...args);
        check(active.acquired);
      }catch(error){
        failed=true;
        throw error;
      }finally{
        if(held.size)pool.afterRead(drain);
        active=undefined;
        if(failed)pool.unlock();
      }
    };
  }
  return {run,publish,promote,demand,acquire,stats:()=>({...costs})};
}
