// Admission owns the numerical lease. A conversation coordinate determines
// scheduling opportunity only. Exact prefix and logits checks stay in GGML.
import {conversations,requestOwner} from './conversation.mjs';
import {identity} from './intent.mjs';

function audience(weights,request,headers){
  const principal=requestOwner(weights,headers);
  const {user,safety_identifier:safety,prompt_cache_key:partition}=request;
  return user==null&&safety==null&&partition==null?principal:
    identity({principal,user:user??null,safety:safety??null,partition:partition??null});
}
function coordinate(operands,body){
  if(body.cache_prompt===false)return;
  // Chat and raw token prompts have different dependency domains.
  if(body.prompt!==undefined)return identity({head:operands.head.key,prompt:JSON.stringify(body.prompt)});
  if(operands.messages.length)return operands.head.key;
}

// A reader owns one recurrent slot. Close the set of ready demands at
// settlement. Later submissions cannot pass any member of that set.
export function successors(weights,reserve,start){
  const disclose=conversations(weights);
  function wave(){
    const order=new Set(),groups=new Map();
    return {order,
      add(entry){
        order.add(entry);
        if(!entry.key)return;
        if(!groups.has(entry.key))groups.set(entry.key,new Set());
        groups.get(entry.key).add(entry);
      },
      remove(entry){
        order.delete(entry);
        const group=groups.get(entry.key);
        if(group?.delete(entry)&&!group.size)groups.delete(entry.key);
      },
      first(key){return (groups.get(key)??order).values().next().value;}
    };
  }
  let ready=wave(),waiting=wave(),current,prior,tainted=false;
  function next(){
    if(current)return;
    while(ready.order.size||waiting.order.size){
      if(!ready.order.size){ready=waiting;waiting=wave();}
      const first=ready.first(prior?.frontier);
      ready.remove(first);
      first.withdraw();
      try{first.resolve(dispatch(first));return;}
      catch(error){first.reject(error);}
    }
  }
  function dispatch(entry){
    const {signal,scope,request,owner,submitted,prepared}=entry;
    signal?.throwIfAborted();
    scope?.();
    const noBorrow=tainted||!!(prior&&prior.owner!==owner);
    // The worker must ignore any state left by a different principal,
    // interrupted dispatch or consumer that declined prompt caching.
    const cachePrompt=noBorrow?false:request.cache_prompt;
    const job=cachePrompt===request.cache_prompt?entry.job:entry.prepare({...request,cache_prompt:cachePrompt});
    const grant=start(job,measure=>{entry.measure=measure;});
    entry.started=performance.now();
    current=entry;
    prior=undefined;
    tainted=true;
    function release(){
      if(current!==entry||!grant.receipt)return;
      if(grant.receipt.outcome==='ok'&&!signal?.aborted&&entry.consent){
        const {usage}=grant.receipt;
        // The last sampled token has no successor evaluation. Exactly
        // one sample therefore leaves the original input row live.
        prior={owner,operands:job.operands,frontier:usage?.generated===1?entry.key:undefined};
        tainted=false;
      }
      current=undefined;
      queueMicrotask(next);
    }
    function settle(f){
      try{return f();}
      catch(error){
        if(!grant.receipt)grant.finish('error');
        throw error;
      }finally{release();}
    }
    return {
      ...grant,cachePrompt,
      get receipt(){return grant.receipt;},
      get state(){return grant.state;},
      finish:outcome=>settle(()=>grant.finish(outcome)),
      observe(span){
        return settle(()=>{
          span.queue?.(prepared-submitted,entry.started-prepared);
          const execution=grant.observe(span);
          return {...execution,end:outcome=>settle(()=>execution.end(outcome))};
        });
      }
    };
  }
  return function submit(request,context,{signal,headers,scope}={}){
    signal?.throwIfAborted();
    scope?.();
    const submitted=performance.now();
    const owner=audience(weights,request,headers);
    const resident=current?.owner===owner&&current.consent?
      current.job.operands:prior?.operands;
    const entry={request,signal,scope,owner,submitted,consent:request.cache_prompt!==false};
    entry.prepare=body=>reserve.prepare(body,context,()=>entry.measure?.(),undefined,
      input=>disclose(input,owner,resident));
    entry.job=entry.prepare(request);
    entry.key=coordinate(entry.job.operands,request);
    entry.prepared=performance.now();
    if(!current&&!ready.order.size&&!waiting.order.size)return dispatch(entry);
    const result=Promise.withResolvers();
    const cancel=()=>{
      ready.remove(entry);
      waiting.remove(entry);
      result.reject(signal.reason);
    };
    signal?.addEventListener('abort',cancel,{once:true});
    waiting.add(Object.assign(entry,result,{withdraw:()=>signal?.removeEventListener('abort',cancel)}));
    return result.promise;
  };
}
