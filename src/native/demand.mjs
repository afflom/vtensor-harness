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

export function shareDemand(evaluate,observe){
  const ready=new Map();
  return function resolve(body,signal,stream,authority,context){
    signal.throwIfAborted();
    if(body.temperature!==0||(body.tools?.length&&body.tool_choice!=='none'))return evaluate(body,signal,stream,context);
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
    const member={stream,finish(error){
      signal.removeEventListener('abort',cancel);
      if(!members.delete(member))return;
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
          await Promise.all([...members].map(async client=>{
            try{await client.stream.flush();}
            catch(error){client.finish(error);}
          }));
          if(!members.size){seal();controller.abort();}
        }
      };
      const end=error=>{seal();for(const client of members)client.finish(error);};
      evaluate(body,controller.signal,fanout,context).then(()=>end(),end);
    }else {
      try{
        if(group.latest)stream.chunk(group.latest);
        observe();
      }catch(error){member.finish(error);}
    }
    return result.promise;
  };
}
