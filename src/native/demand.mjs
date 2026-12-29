import {id} from './output.mjs';
import {declaration} from './contracts.mjs';
import {answer} from '../prism/fulfillment.mjs';
import {address} from '../prism/admission.mjs';

// A live demand owns the numerical lease. A connection owns only its
// subscription and output verifier. Never multicast stochastic choices,
// tool effects or a suffix whose preceding output was already delivered.
// The worker reports prompt progress as an assistant-role delta. It is
// a replacement observation, not a generated token. Only this exact wire
// shape may be replayed to a consumer arriving during prompt evaluation.
function progressOnly(frame){
  if(!frame.prompt_progress||frame.usage||frame.choices?.length!==1)return false;
  const choice=frame.choices[0],d=choice?.delta;
  return choice?.index===0 && choice.finish_reason==null && choice.logprobs==null &&
    Object.keys(choice).every(k=>['index','delta','finish_reason','logprobs'].includes(k)) &&
    d?.role==='assistant' && d.content===null &&
    Object.keys(d).every(k=>k==='role'||k==='content');
}

// These are the controls of the admitted greedy Chat wire contract. Unknown
// extensions (including a replacement sampler chain) have no such proof.
// They retain their own sequence and pass through unchanged.
const greedyFields=new Set([
  'model','messages','stream','stream_options','return_progress','temperature',
  'top_p','frequency_penalty','presence_penalty','seed','n','max_tokens',
  'max_completion_tokens','n_predict','chat_template_kwargs','reasoning_effort',
  'tools','tool_choice','parallel_tool_calls','response_format','cache_prompt',
  'stop','logprobs','top_logprobs','logit_bias','safety_identifier','user','prompt_cache_key'
]);
function shareable(body){
  return body.temperature===0 && Object.keys(body).every(k=>greedyFields.has(k)) &&
    (!body.tools?.length||body.tool_choice==='none'||declaration(body)!==undefined);
}

// A physical proposal is not a callable effect. Bind the same proposal to
// fresh identifiers in each additional history. Retain the bijection across
// split deltas. Never repair missing, changed or duplicated upstream IDs.
function subscription(body,stream){
  const contract=declaration(body);
  const verifier=contract?answer(contract):undefined;
  const calls=new Map();
  let avoidedPrefill,avoidedGeneration;
  function local(call){
    if(!call.id)return call;
    if(!calls.has(call.id))calls.set(call.id,id('call'));
    return {...call,id:calls.get(call.id)};
  }
  return {
    ping:()=>stream.ping(),
    flush:()=>stream.flush(),
    confirm:()=>stream.confirm(),
    chunk(frame){
      const choice=frame.choices?.[0];
      let data=choice?.delta;
      if(data?.tool_calls?.length){
        data={...data,tool_calls:data.tool_calls.map(local)};
        frame={...frame,choices:[{...choice,delta:data}]};
      }
      if(choice&&verifier){
        verifier.append(data?.content,data);
        if(choice.finish_reason!=null)verifier.complete(choice.finish_reason);
      }
      if(frame.usage){
        const {prompt_tokens,completion_tokens,prompt_tokens_details}=frame.usage;
        if(prompt_tokens_details?.cached_tokens!=null)
          avoidedPrefill=prompt_tokens-prompt_tokens_details.cached_tokens;
        avoidedGeneration=completion_tokens;
      }
      stream.chunk(frame);
    },
    settle(ok){
      return {calls:calls.size,fulfillment:verifier?.finish(ok),
        verificationMicros:verifier?.verificationMicros,
        ...(ok?{avoidedPrefill,avoidedGeneration}:{})};
    }
  };
}

export function shareDemand(evaluate,observe){
  const ready=new Map();
  return function resolve(body,signal,stream,authority,context){
    signal.throwIfAborted();
    if(!shareable(body))return evaluate(body,signal,stream,context);
    const key=context?address({authority,demand:context.demand}):address({authority,body});
    let group=ready.get(key);
    const first=!group;
    if(first){
      const controller=new AbortController(),members=new Set();
      group={controller,members,seal(){if(ready.get(key)===group)ready.delete(key);}};
      ready.set(key,group);
    }
    const {members,controller,seal}=group;
    const result=Promise.withResolvers();
    const delivery=first?stream:subscription(body,stream);
    let observation;
    let draining;
    const member={stream:delivery,async flush(){
      if(!members.has(member))return;
      try{
        const pending=delivery.flush();
        if(!pending)return;
        // Each write owns a revocable dependency. A cancelled consumer
        // need not drain a socket before another can receive more output.
        const barrier=Promise.withResolvers();
        draining=barrier.resolve;
        Promise.resolve(pending).then(barrier.resolve,barrier.reject);
        if(!members.has(member))draining();
        await barrier.promise;
      }catch(error){member.finish(error);}
      finally{draining=undefined;}
    },finish(error){
      signal.removeEventListener('abort',cancel);
      if(!members.delete(member))return;
      draining?.();
      if(!first){
        try{
          const receipt=delivery.settle(!error);
          observation?.shared?.(receipt);
        }catch(e){error??=e;}
        finally{observation?.end?.(error?(signal.aborted?'cancelled':'error'):'ok');}
      }
      if(error)result.reject(error);
      else result.resolve();
    }};
    function cancel(){
      member.finish(signal.reason);
      if(!members.size){seal();controller.abort(signal.reason);}
    }
    members.add(member);
    signal.addEventListener('abort',cancel,{once:true});
    if(first){
      function each(method,value){
        for(const client of members){
          try{client.stream[method](value);}
          catch(error){client.finish(error);}
        }
        if(!members.size){seal();controller.abort();}
      }
      const fanout={
        ping:()=>each('ping'),
        chunk(frame){
          if(progressOnly(frame))group.latest=frame;
          else if(frame.choices?.length||frame.usage){group.latest=undefined;seal();}
          each('chunk',frame);
        },
        confirm(){seal();each('confirm');},
        async flush(){
          await Promise.all(Array.from(members,client=>client.flush()));
          if(!members.size){seal();controller.abort();}
        }
      };
      const end=error=>{seal();for(const client of members)client.finish(error);};
      evaluate(body,controller.signal,fanout,context).then(()=>end(),end);
    }else {
      try{
        observation=observe(context);
        if(group.latest)delivery.chunk(group.latest);
      }catch(error){member.finish(error);}
    }
    return result.promise;
  };
}
