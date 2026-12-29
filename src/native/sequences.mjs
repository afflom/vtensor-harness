import {providerScope} from '../prism/execution.mjs';

// A lane exclusively owns one causal history and its idle barrier. The
// host owns the admission queue, shared immutable operands and shutdown.
// The host must synchronously reserve the resources before returning a
// promise for a new lane. An unsupported placement must not start a child.
export function sequences(primary,extend){
  const waiting=new Set(), running=new Set(), joins=new Set();
  const fault=new AbortController();
  function lane(backend){
    const scope=providerScope();
    scope.step('bind');
    return {backend,scope,progress:null};
  }
  const root=lane(primary);
  function release(slot){
    running.delete(slot);
    pump();
    if(!running.size){for(const join of joins)join();joins.clear();}
  }
  function reconsider(){
    if(waiting.size)pump();
  }
  function pump(){
    for(const task of waiting){
      if(task.key!==undefined&&[...running].some(slot=>slot.key===task.key))continue;
      let lease;
      if([...running].some(s=>s.lane===root)){
        try{lease=extend?.(task.signal);}
        catch(error){task.reject(error);continue;}
        if(!lease)break;
      }
      task.withdraw();
      const slot={key:task.key,lane:lease?undefined:root};
      running.add(slot);
      async function drop(){
        if(slot.lane){
          slot.lane.backend.graphs?.removeEventListener('complete',reconsider);
          slot.lane.progress=null;
        }
        try{
          const surrender=slot.surrender;
          slot.surrender=undefined;
          try{await surrender?.();}
          catch(error){fault.abort(error);}
          finally{await lease?.close();}
        }finally{release(slot);}
      }
      async function assign(){
        if(lease)slot.lane=lane(await lease.ready);
        task.signal.throwIfAborted();
        const state=slot.lane;
        if(extend?.claim){
          slot.surrender=await extend.claim(state.backend.team);
          task.signal.throwIfAborted();
        }
        state.backend.graphs?.addEventListener('complete',reconsider);
        task.resolve({state,release:drop,
          async finish(outcome){
            const {scope,backend}=state;
            if(outcome==='ok'){scope.step('confirm');scope.step('finish');}
            else scope.step(outcome==='cancelled'?'revoke':'reject');
            try{await backend.waitIdle();scope.step('idle');}
            catch(error){
              scope.step('invalidate');
              if(state===root)fault.abort(error);
              throw error;
            }
          }});
      }
      assign().catch(async error=>{try{await drop();}catch(failure){error=failure;}task.reject(error);});
    }
  }
  return {fault,root,
    progress(state,counts){
      state.progress=counts;
      reconsider();
    },
    acquire(signal,key){
      signal.throwIfAborted();
      return new Promise((resolve,reject)=>{
        const cancel=()=>task.reject(signal.reason);
        const task={signal,key,resolve,
          withdraw(){waiting.delete(task);signal.removeEventListener('abort',cancel);},
          reject(error){task.withdraw();reject(error);}};
        waiting.add(task);
        signal.addEventListener('abort',cancel,{once:true});
        pump();
      });
    },
    get busy(){return running.size>0;},
    get queued(){return waiting.size;},
    status(){
      const sequences=Array.from(running,({lane,surrender})=>lane?{
        state:lane.scope.state,progress:lane.progress,workers:surrender?lane.backend.team.width:0
      }:{state:'Starting',progress:null,workers:0});
      const active=sequences.find(s=>s.state!=='Starting');
      return {busy:this.busy,queued:this.queued,progress:active?.progress??null,
        providerState:active?.state??root.scope.state,sequences};
    },
    join(){return running.size?new Promise(done=>joins.add(done)):Promise.resolve();}
  };
}
