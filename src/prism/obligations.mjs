import {executionFrontier} from './frontier.mjs';
import {identity} from './intent.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import {bind} from '../../prism/obligations/instance.mjs';

// A provider-owned invocation distinguishes even mathematically identical
// requests. A graph key alone never confers a physical grant.
function occurrence(invocation,step){
  if(!isLabel(6,invocation))throw Error('Missing invocation identity');
  return identity({invocation,step:step.key});
}

export function frontierRead(invocation,step,view,grant){
  if(view.access!=='immutable'||step.operands[view.port]!==view.operand||view.scope!==grant.scope||
     view.operation!==step.operation||view.semantics!==step.semantics)
    throw Error('Incompatible operand binding');
  return {consumer:occurrence(invocation,step),port:view.port,operand:view.operand,
    representation:view.representation,authority:grant.key,lease:view.lease,
    access:'immutable',requires:[step.prior,...step.operands]};
}

// One closed graph per physical authority. Keep the original arbiter as
// the sole owner of workspace, numerical dispatch and cancellation.
export function operandFrontier(record,bytes,expected,host){
  const evaluate=bind(record,bytes,expected);
  const views=new Map(record.manifest.views.map(v=>[v.key,Object.freeze({...v})]));
  const positions=new Map();
  for(const use of record.manifest.uses){
    if(!positions.has(use.consumer))positions.set(use.consumer,new Map());
    positions.get(use.consumer).set(use.port,{key:use.key,held:use.held,view:views.get(use.view),
      required:new Set(use.dependencies)});
  }
  const pins=new Set();
  let prior,decisions;
  function inspect(){
    const facts=host.snapshot();
    if(!Array.isArray(facts)||!Object.isFrozen(facts))throw Error('Expected an immutable evidence snapshot');
    if(prior!==facts){
      const outputs=Object.freeze(evaluate(pins.size?[...facts,...pins]:facts));
      const acquire=new Set(),readable=new Set();
      for(const {op,key} of outputs){
        if(op==='acquire')acquire.add(key);
        if(op==='readable')readable.add(key);
      }
      decisions={outputs,acquire,readable};
      prior=facts;
    }
    return decisions;
  }
  const live=new Map(),bound=new WeakMap();
  const dispatch=executionFrontier({...host,
    bind(request,step){
      const view=host.bind(request,step);
      if(!view)return;
      const consumer=occurrence(host.invocation(request),step);
      const entry=positions.get(consumer)?.get(view.port);
      if(!entry||live.has(entry.key)||!inspect().acquire.has(entry.key))return;
      if(!entry.required.has(step.prior)||step.operands.some(k=>!entry.required.has(k)))return;
      const v=entry.view;
      if(view.access!==v.access||view.lease!==v.lease||view.representation!==v.representation||view.operand!==v.operand)return;
      live.set(entry.key,request);
      bound.set(request,entry);
      return view;
    },
    authorize(request,step,view){
      const entry=bound.get(request),grant=host.authorize(request,step,view);
      if(!grant||grant.key!==entry.view.authority)return;
      const now=inspect();
      if((pins.has(entry.held)?now.readable:now.acquire).has(entry.key))return grant;
    },
    async execute(view,batch,lease,control){
      const held=batch.map(request=>bound.get(request).held);
      for(const fact of held)pins.add(fact);
      prior=undefined;
      try{return await host.execute(view,batch,lease,control);}
      finally{
        for(const fact of held)pins.delete(fact);
        prior=undefined;
      }
    }
  });
  return {
    inspect:()=>inspect().outputs,
    async submit(request){
      if(bound.has(request))return {state:'denied'};
      try{return await dispatch(request);}
      finally{
        const entry=bound.get(request);
        if(entry){live.delete(entry.key);bound.delete(request);}
      }
    }
  };
}
