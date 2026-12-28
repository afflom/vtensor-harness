// The target owns committed tokens. A proposal is only a claim about the
// next target decision. Even a correct ordinal does not identify its KV,
// recurrent state or residual. Teacher forcing always uses the target edge.
import {identity} from './intent.mjs';

function ordinal(id){
  if(!Number.isSafeInteger(id)||id!==(id>>>0))throw Error('Invalid token ordinal');
  return id;
}

// The caller grants one independent chain per graph. Consume input once,
// without a context-length array. Closing the iterator retires live roots.
export function* verifiedGreedy({target,readout,binding,draft,check,resume},prompt){
  let state,forecast,first;
  // The root is granted independently of the backing store. It commits
  // to both predecessor histories AND to the unconsumed target token.
  function permit(lease,action,subject){
    const request=Object.freeze({scope:lease.scope,binding,action,subject});
    if(lease.signal.aborted||lease.authorize(request)!==true||lease.signal.aborted)
      throw Error('Unauthorized generation checkpoint');
  }
  let consume;
  const guard=()=>{check();consume?.();};
  function save(lease,actual,pending){
    const {key,position}=state.successor;
    permit(lease,'checkpoint',actual.key);
    // At the first boundary the next proposal has not yet been read.
    // Only an explicit request to persist that frontier demands it.
    if(pending)ordinal(pending.predict());
    const a=target.retain(state.successor,lease);
    const b=draft?.retain(forecast,lease);
    const pin={scope:lease.scope,binding,decision:actual.key,token:actual.token,
      target:{key,position,address:a.address,equivalent:a.equivalent},
      forecast:b?{...b.pin,position:forecast.position}:null};
    guard();
    permit(lease,'checkpoint',actual.key);
    return {root:identity(pin),pin,costs:[a.costs,...(b?[b.costs]:[])]};
  }
  function replace(next){
    const prior=state;
    state=next;
    if(prior&&prior.successor!==next.successor)target.release(prior.successor);
  }
  function evaluate(id){
    guard();
    replace(target(Uint32Array.of(ordinal(id)),state?.successor));
    guard();
  }
  function decision(){
    guard();
    const {output,successor}=readout(state.output);
    try{
      guard();
      if(!(output instanceof Uint32Array)||output.length!==1)throw Error('Invalid target decision');
      return {token:output[0],key:identity({binding,hidden:state.successor.key,readout:successor.key})};
    }finally{readout.release(successor);}
  }
  function* pairs(){
    for(const id of prompt){
      ordinal(id);
      if(state)yield {id,residual:state.output};
      evaluate(id);
    }
    if(!state)throw Error('Empty prompt');
    first=decision();
    yield {id:first.token,residual:state.output};
  }
  function* inputs(){
    for(const id of prompt){
      guard();
      yield Uint32Array.of(ordinal(id));
    }
  }
  try{
    let pending;
    if(resume){
      if(prompt!==undefined)throw Error('Ambiguous generation source');
      const {root,lease}=resume,pin=structuredClone(resume.pin);
      if(identity(pin)!==root||pin.scope!==lease.scope||pin.binding!==binding||
        Boolean(draft)!==Boolean(pin.forecast))throw Error('Unbound generation checkpoint');
      consume=()=>permit(lease,'continue',root);
      guard();
      state=target.restore(pin.target.address,lease);
      if(state.successor.key!==pin.target.key||state.successor.position!==pin.target.position||
        state.equivalent!==pin.target.equivalent)throw Error('Invalid target lineage');
      const costs=[state.costs];
      if(draft){
        const prior=draft.restore(pin.forecast,lease);
        forecast=prior.successor;
        if(forecast.position!==pin.forecast.position)throw Error('Invalid forecast lineage');
        if(forecast.position===state.successor.position)pending={predict:()=>prior.prediction};
        else if(forecast.position+1!==state.successor.position)throw Error('Misaligned prediction');
        costs.push(prior.costs);
      }
      guard();
      first={token:ordinal(pin.token),key:pin.decision};
      resume.restored?.(costs);
    }else if(draft){
      guard();
      pending=draft.prepare(pairs());
      forecast=pending.successor;
    }else{
      guard();
      replace(target.prefill(inputs()));
      first=decision();
    }
    let actual=first,proposal;
    for(;;){
      guard();
      if(forecast&&forecast.position+(pending?0:1)!==state.successor.position)throw Error('Misaligned prediction');
      // The proposal was made at the preceding position. Both schedules
      // expose the same public target address regardless of agreement.
      if(!resume||actual!==first){
        const request=yield Object.freeze({...actual,position:state.successor.position,
          ...(proposal===undefined?{}:{proposal,accepted:proposal===actual.token})});
        guard();
        if(request!==undefined)return save(request,actual,pending);
      }
      guard();
      if(draft){
        if(pending){
          proposal=ordinal(pending.predict());
          pending=undefined;
        }else{
          const next=draft.advance(actual.token,state.output,forecast);
          const prior=forecast;
          forecast=next.successor;
          if(prior!==forecast)draft.release(prior);
          proposal=ordinal(next.prediction);
        }
        guard();
        if(forecast.position!==state.successor.position)throw Error('Misaligned prediction');
      }
      evaluate(actual.token);
      actual=decision();
    }
  }finally{
    try{if(forecast)draft.release(forecast);}
    finally{if(state)target.release(state.successor);}
  }
}
