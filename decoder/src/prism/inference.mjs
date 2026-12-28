// An execution family owns immutable executable operands. Each stream owns
// one causal frontier. Advancing retires the old handle after the new state
// has acquired its edges. Branches use the lower-level graph interface.
import {identity} from './intent.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {priceFrontier} from './frontier.mjs';
import {coverage} from './coverage.mjs';
import {executionFamily} from './transition.mjs';
import {selectRealization} from './continuation.mjs';
import {timeline} from './schedule.mjs';

// Before the first activation there is no predecessor handle. The entire
// prefix can compete with a stored frontier as one scheduled dependency.
// The caller pins the causal key separately from each physical root.
function initial(run,subject,quotes,binding,verified,guard,measured=false){
  const options=[];
  const limit=run.stats().poolCapacityBytes;
  for(const {kind,schedule,store,address,input,inputs,receipt,scope} of quotes){
    if(kind==='live')continue;
    if(kind==='restore'){
      if(!store||!address)throw Error('Incomplete restoration quote');
      const request=Object.freeze({binding,scope:store.scope,verified,action:'restore',subject:address});
      options.push({subject,schedule,receipt,scope,store,capacity:Math.min(limit,store.capacity),
        enabled:()=>!store.signal.aborted&&store.authorize(request)===true&&
          store.authorize(Object.freeze({...request,action:'consume'}))===true&&!store.signal.aborted,
        use:()=>run.restore(address,store)});
    }else if(kind==='prefill'||kind==='advance'){
      options.push({subject,schedule,receipt,capacity:limit,enabled:()=>true,
        use:()=>kind==='prefill'?run.prefill(inputs):run(input)});
    }else throw Error('Unknown frontier realization');
  }
  const {offer,costs}=selectRealization(subject,options);
  guard();
  if(measured&&offer.scope!==undefined&&offer.store.scope!==offer.scope)throw Error('Changed restoration scope');
  const result=offer.use();
  if(result.successor.key!==subject)throw Error('Unexpected causal result');
  return {...result,schedule:costs,...(measured?{receipt:offer.receipt}:{})};
}

export function inference(graphs,sources,retention){
  const members=Array.from(graphs);
  let proofs;
  function requirementsForBindings(){return proofs??=coverage(members,family);}
  const backing=Array.from(sources,source=>{
    if(typeof source.check!=='function'||!(source.signal instanceof AbortSignal))
      throw Error('Missing immutable source lease');
    return {check:source.check.bind(source),signal:source.signal};
  });
  if(!backing.length)throw Error('Missing immutable source lease');
  // Immutable source authority outlives individual sessions. A changed
  // source retires even the rows that would otherwise require no reads.
  const storage=retention?new AbortController():undefined;
  const residence=retention?{...retention,signal:AbortSignal.any([
    storage.signal,retention.signal,...backing.map(b=>b.signal)
  ])}:undefined;
  const family=executionFamily(members,residence);
  // The first successful admission establishes the physical row program.
  // Subsequent offers may change the activation guest. Price only those
  // which can use the leased memory. The owner independently checks every
  // selected grant against its actual authenticated module at acquisition.
  let program,mode;
  function eligible(offers,verified){
    if(!residence)return offers;
    residence.signal.throwIfAborted();
    if(mode!==undefined&&mode!==verified)return [];
    return Array.from(offers).filter(o=>o.capacity<=residence.capacity&&
      (!program||o.module instanceof Uint8Array&&kappa(o.module)===program));
  }
  function open(signal,verified,admit,offers){
    if(!(signal instanceof AbortSignal))throw Error('Missing provider lifetime');
    const controller=new AbortController();
    const lifetime=AbortSignal.any([controller.signal,signal,...(residence?[residence.signal]:backing.map(b=>b.signal))]);
    function close(){controller.abort();}
    // A wholly resident step can run without any reader callbacks. It still
    // needs live authority and unchanged backing before publishing its result.
    function check(){
      lifetime.throwIfAborted();
      try{
        for(const source of backing)source.check();
        lifetime.throwIfAborted();
      }catch(e){close();storage?.abort();throw e;}
    }
    check();
    const candidates=residence?Array.from(offers,o=>({...o,module:new Uint8Array(o.module)})):offers;
    const host=admit(lifetime,candidates);
    check();
    if(residence&&!program){
      const selected=candidates.find(o=>o.provider===host.provider&&
        family.describe(o.module,o.activation)===host.provider);
      if(!selected){close();throw Error('Missing projection identity');}
      program=kappa(selected.module);
      mode=verified;
    }
    function start(graph,observe,lease){
      check();
      if(!(lease instanceof AbortSignal))throw Error('Missing sequence lifetime');
      const own=new AbortController();
      const active=AbortSignal.any([lifetime,lease,own.signal]);
      const run=host.start(graph,observe,active);
      let previous,busy=false;
      const stop=()=>own.abort();
      function guard(){
        active.throwIfAborted();
        check();
        active.throwIfAborted();
      }
      function execute(action,advance){
        if(busy)throw Error('Occupied sequence');
        busy=true;
        try{
          guard();
          const result=action();
          guard();
          if(advance){
            if(previous&&previous!==result.successor)run.release(previous);
            previous=result.successor;
          }
          return result;
        }catch(e){stop();throw e;}
        finally{busy=false;}
      }
      // Only the cursor may supply handles. Callers quote the live
      // frontier, a granted extent or a transition from this frontier.
      // A causal key is distinct from the address of its serialization.
      function resolve(subject,quotes){
        if(!previous)return initial(run,subject,quotes,graph.binding,verified,guard);
        const capacity=run.stats().poolCapacityBytes;
        const offers=[];
        for(const {kind,schedule,store,address,input} of quotes){
          switch(kind){
            case 'live':
              if(previous.key===subject)offers.push({subject,schedule,capacity,handle:previous});
              break;
            case 'restore':
              if(!store||!address)throw Error('Incomplete restoration quote');
              // run.resolve enforces the store's grant. A larger store
              // cannot expand this executing provider's physical grant.
              if(store.capacity>capacity&&timeline({steps:[]},schedule).peakBytes>capacity)break;
              offers.push({subject,schedule,lease:store,address});
              break;
            case 'advance':
              if(!ArrayBuffer.isView(input))throw Error('Missing activation');
              offers.push({subject,schedule,capacity,activation:input,previous});
              break;
            default:throw Error('Unknown frontier realization');
          }
        }
        return run.resolve(subject,offers);
      }
      let context;
      const pricing=()=>context??=identity({binding:graph.binding,provider:host.provider,authority:host.authority,verified});
      // A fresh stream may price through the disclosed suffix. Rebuilding
      // a prefix warms different operands than reading a saved state.
      function recover({key,demand},choices,trust){
        if(previous)throw Error('Occupied frontier');
        const quotes=priceFrontier(pricing(),{key,demand},choices,trust);
        guard();
        return initial(run,key,quotes,graph.binding,verified,guard,true);
      }
      return Object.freeze({
        get pricing(){return pricing();},
        recover:(target,choices,trust)=>execute(()=>recover(target,choices,trust),true),
        resolve:(subject,quotes)=>execute(()=>resolve(subject,quotes),true),
        advance:input=>execute(()=>run(input,previous),true),
        prefill:inputs=>execute(()=>run.prefill(inputs,previous),true),
        restore:(address,store)=>execute(()=>run.restore(address,store),true),
        retain:store=>execute(()=>run.retain(previous,store),false),
        close:stop,signal:active,stats:run.stats
      });
    }
    return Object.freeze({start,close,signal:lifetime,stats:host.stats,
      provider:host.provider,subject:host.subject,authority:host.authority,costs:host.costs});
  }
  function realize({record,offer,verify,signal,costs}){
    const verified=record.descriptor.scope==='execution';
    const method=verified?family.session:family.compare;
    const host=open(signal,verified,(s,[candidate])=>method(candidate,verify,s),[offer]);
    if(host.authority!==record.descriptor.authority){
      host.close();
      throw Error('Unbound realization authority');
    }
    return Object.freeze({...host,coverage:record,costs});
  }
  const {bindings,subject,describe,count,distinct,requirements}=family;
  return Object.freeze({bindings,subject,describe,count,distinct,requirements,residence:family.residence,
    get coverage(){
      const {definition,demands,incidence}=requirementsForBindings();
      return Object.freeze({definition,demands,incidence});
    },
    calibrate:(offer,issue,signal)=>realize(requirementsForBindings().calibrate(offer,issue,signal)),
    selectBound:options=>realize(requirementsForBindings().choose({...options,
      offers:eligible(options.offers,options.scope==='execution')})),
    session:(offer,verify,signal)=>open(signal,true,(s,[candidate])=>family.session(candidate,verify,s),[offer]),
    select:(offers,verify,price,signal)=>open(signal,true,(s,choices)=>family.select(choices,verify,price,s),eligible(offers,true)),
    compare:(offer,verify,signal)=>open(signal,false,(s,[candidate])=>family.compare(candidate,verify,s),[offer])});
}
