import {address} from '../prism/admission.mjs';

// A live demand owns the numerical lease. A connection owns only its
// subscription and output verifier. Never multicast stochastic choices,
// tool effects or a suffix whose preceding output was already delivered.
export function shareDemand(evaluate,observe){
  const ready=new Map();
  return function resolve(body,signal,stream,authority,context){
    signal.throwIfAborted();
    if(body.temperature!==0||body.tools?.length)return evaluate(body,signal,stream,context);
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
          if(frame.choices?.length||frame.usage)seal();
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
    }else observe();
    return result.promise;
  };
}
