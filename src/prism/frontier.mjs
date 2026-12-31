// A frontier belongs to one provider. Only its trusted binding can resolve
// graph addresses to pinned, read-only views and authorize individual edges.
import {trace} from '@opentelemetry/api';
import {admitIntent,missing} from './intent.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';

const requireFact=ok=>{if(!ok)throw Error('Invalid physical execution evidence');};
const positive=x=>Number.isSafeInteger(x)&&x>0;
const address=x=>typeof x==='string'&&isLabel(6,x);

// One execution lane with a grant shared by all ready, equal-layout slots.
// Charge the actual cost function of the provider for each admissible width.
// Dynamic programming covers every partition without enumerating subsets.
// Width-only prices require exchangeable private slots, never private results.
export function partition(count,available,quote){
  requireFact(positive(count)&&Number.isSafeInteger(available)&&available>=0);
  const offers=[];
  let unit;
  for(let width=1;width<=count;width++){
    const offer=quote(width);
    if(offer===undefined)continue;
    const {bytes,cost}=offer;
    unit??=offer.unit;
    requireFact(typeof unit==='string'&&unit.length>0&&unit===offer.unit&&positive(bytes)&&positive(cost));
    if(bytes<=available)offers.push({width,bytes,cost});
  }
  if(!offers.length)return [];
  // The full traversal attains the lower bound on every nonempty plan.
  if(offers.at(-1).width===count&&offers.every(o=>o.cost>=offers.at(-1).cost))
    return [offers.at(-1)];
  const best=[{cost:0,peak:0}];
  for(let n=1;n<=count;n++){
    for(const offer of offers){
      if(offer.width>n)break;
      const prior=best[n-offer.width];
      if(!prior)continue;
      const cost=prior.cost+offer.cost,peak=Math.max(prior.peak,offer.bytes);
      if(!positive(cost))continue;
      if(!best[n]||cost<best[n].cost||(cost===best[n].cost&&peak<best[n].peak))
        best[n]={offer,cost,peak};
    }
  }
  if(!best[count])return [];
  const plan=[];
  for(let n=count;n;n-=best[n].offer.width)plan.push(best[n].offer);
  return plan;
}

// One arbiter per execution lane. A capability is a host-owned immutable
// object, not a digest supplied by a client. A new grant or a remapping
// creates a new lease. Private causal histories never become group keys.
export function executionFrontier({operations,bind,authorize,ready,workspace,execute,
  tracer=trace.getTracer('prism.frontier')}){
  const offered=new Set(operations),groups=new Map(),active=new WeakSet();
  const admitted=new WeakMap(),indices=new WeakMap();
  let running=false;
  function status({request,step,view,needs,authority}){
    if(request.signal?.aborted)return 'cancelled';
    const grant=authorize(request,step,view);
    if(view.signal?.aborted||authority.signal?.aborted||!grant||grant.scope!==view.scope||grant!==authority||!view.live()||
      missing([step.operation],offered,grant.operations).length)return 'denied';
    const seen=ready(request,step);
    return missing(needs,seen,seen).length?'blocked':'ready';
  }
  function settle(entry,outcome){
    active.delete(entry.request);
    entry.resolve(outcome);
  }
  function current(entry){
    const state=status(entry);
    if(state==='ready')return true;
    settle(entry,{state});
    return false;
  }
  function admit(request){
    const {intent,key}=request;
    requireFact(Object.isFrozen(request));
    let index=indices.get(intent);
    if(!index){
      index=new Map(intent.steps.map(step=>[step.key,step]));
      indices.set(intent,index);
    }
    const step=index.get(key);
    requireFact(step);
    const view=bind(request,step);
    if(!view)return;
    const {inputs,port,operand,semantics,operation,representation,byteLength,scope}=view;
    requireFact(Object.isFrozen(view)&&scope&&typeof scope==='object'&&Object.isFrozen(scope)&&
      Array.isArray(inputs)&&Object.isFrozen(inputs)&&inputs.length===step.operands.length&&
      inputs[port]===operand&&step.operands.every((id,i)=>inputs[i]===null||inputs[i]===id)&&
      Number.isSafeInteger(port)&&port>=0&&address(operand)&&operand===step.operands[port]&&
      address(representation)&&semantics===step.semantics&&operation===step.operation&&positive(byteLength));
    const authority=authorize(request,step,view);
    if(!authority)return;
    requireFact(Object.isFrozen(authority)&&Array.isArray(authority.operations)&&Object.isFrozen(authority.operations));
    // Receipts never transfer to another grant, even for the same graph.
    let graphs=admitted.get(authority);
    if(!graphs?.has(intent)){
      if(missing(intent.requirements,offered,authority.operations).length)return;
      admitIntent(intent,offered,authority.operations);
      if(!graphs)admitted.set(authority,graphs=new WeakSet());
      graphs.add(intent);
    }
    return {request,step,view,authority,needs:[step.prior,...step.operands]};
  }
  // No individual subscriber owns the shared producer. A cooperative
  // executor checks live() between indivisible operations. Revocation also
  // aborts pending transport if no authorized consumer remains.
  async function traverse(view,batch,lease){
    const controller=new AbortController();
    const listeners=new Set();
    const live=()=>batch.map(e=>status(e)==='ready');
    const withdraw=()=>{
      if(!live().some(Boolean))controller.abort();
    };
    for(const {request,authority} of batch){
      for(const signal of [request.signal,authority.signal,view.signal])
        if(signal)listeners.add(signal);
    }
    for(const signal of listeners)signal.addEventListener('abort',withdraw);
    try{
      const values=await execute(view,batch.map(e=>e.request),lease,{signal:controller.signal,live});
      requireFact(Array.isArray(values)&&values.length===batch.length);
      for(const result of values)requireFact(result&&typeof result.ok==='boolean');
      return values;
    }catch(error){
      if(!controller.signal.aborted)throw error;
      return batch.map(()=>({ok:false}));
    }finally{
      for(const signal of listeners)signal.removeEventListener('abort',withdraw);
    }
  }
  async function drain(){
    const span=tracer.startSpan('prism.physical.frontier');
    let traversals=0,bytes=0,logical=0,peak=0,completed=0,failed=0;
    try{
      while(groups.size){
        const [view,queue]=groups.entries().next().value;
        groups.delete(view);
        let batch=queue;
        try{
          const live=queue.filter(current);
          if(!live.length)continue;
          const [offer]=partition(live.length,workspace.available(),n=>view.quote(n));
          if(!offer){
            for(const entry of live)settle(entry,{state:'unplaced'});
            continue;
          }
          batch=live.splice(0,offer.width);
          // Other ready views get a turn before another grant. New arrivals
          // can join the remaining work, never a traversal already running.
          if(live.length)groups.set(view,live);
          const lease=workspace.acquire(offer.bytes,view);
          requireFact(lease);
          try{
            requireFact(lease.view===view&&lease.bytes===offer.bytes);
            peak=Math.max(peak,offer.bytes);
            ++traversals;
            bytes+=view.byteLength;
            logical+=batch.length*view.byteLength;
            const values=await traverse(view,batch,lease);
            // The backend returns owned values. The lease only covers scratch.
            for(const [i,e] of batch.entries()){
              if(!current(e))continue;
              const result=values[i];
              if(result.ok)++completed;else ++failed;
              settle(e,result.ok?{state:'complete',key:e.step.key,value:result.value}:{state:'failed'});
            }
          }finally{lease.release();}
        }catch(error){
          for(const e of batch){
            active.delete(e.request);
            e.reject(error);
          }
        }
      }
    }finally{
      running=false;
      span.setAttributes({'prism.frontier.traversals':traversals,
        'prism.frontier.operand_bytes':bytes,'prism.frontier.logical_bytes':logical,
        'prism.frontier.workspace_peak_bytes':peak,'prism.frontier.completed':completed,
        'prism.frontier.failed':failed});
      span.end();
    }
  }
  // No batch timer or demand prediction. Resolve everything disclosed by
  // the current turn as soon as the lane is free.
  return function submit(request){
    return new Promise((resolve,reject)=>{
      requireFact(!active.has(request));
      if(request.signal?.aborted)return resolve({state:'cancelled'});
      const entry=admit(request);
      if(!entry)return resolve({state:'denied'});
      const state=status(entry);
      if(state!=='ready')return resolve({state});
      active.add(request);
      if(!groups.has(entry.view))groups.set(entry.view,[]);
      groups.get(entry.view).push({...entry,resolve,reject});
      if(!running){
        running=true;
        queueMicrotask(drain);
      }
    });
  };
}
