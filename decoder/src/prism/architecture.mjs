// A schedule declares composition and parameter relationships. Storage
// ownership stays with the reader. Names are used only to resolve ports.
import {planeDomain} from './planes.mjs';
import {identity} from './intent.mjs';
import {bindTransition,compose} from './transition.mjs';
import {greedySelection} from './decoders.mjs';

const positive=n=>Number.isSafeInteger(n)&&n>0;
function check(ok,reason){if(!ok)throw Error(reason);}

// A state input has exactly one successor in the lowered expression.
// Empty causal domains and fixed zero-valued domains differ at genesis.
function frontier({inputs,successors,plan},config){
  const initial=inputs.map(()=>null);
  const edges=successors.map(({input,step})=>{
    const writer=plan[step],slot=inputs[input].key;
    const {primitive}=JSON.parse(writer.meaning);
    check(writer.state.includes(slot),'Unrelated successor');
    let words=null;
    switch(primitive){
      case 'append':case 'appendHalf':case 'poolKeys':case 'tokenHistory':break;
      case 'delta':
        check([config.heads,config.d].every(positive),'Invalid delta domain');
        words=config.heads*config.d*config.d;
        break;
      case 'shift':{
        const readers=plan.filter(op=>op.state.includes(slot)&&
          JSON.parse(op.meaning).primitive==='conv'&&op.sources[0]===writer.sources[0]);
        check(readers.length===1,'Ambiguous history geometry');
        const {attrs}=JSON.parse(readers[0].meaning);
        const stride=attrs.stride===undefined?1:config[attrs.stride];
        check([stride,config.kernel,config.channels].every(positive),'Invalid history domain');
        words=(config.kernel-1)*stride*config.channels;
        break;
      }
      default:throw Error('Unknown state domain');
    }
    check(words===null||Number.isSafeInteger(words),'Unaddressable state');
    initial[input]=words;
    return Object.freeze({input,step,writer:writer.key,words});
  });
  return {initial,edges:Object.freeze(edges)};
}

export function bindStages(operands,read,contraction,laws,declare){
  check(typeof read==='function','Missing tensor reader');
  const inventory=new Map(),uses=new Map(),programs=new Map();
  const layout=[],instances=[],deferred=[];
  for(const w of operands){
    check(typeof w.name==='string'&&w.name.length&&!inventory.has(w.name)&&
      typeof w.source==='string'&&w.source.length&&Number.isSafeInteger(w.offset)&&w.offset>=0&&
      positive(w.bytes)&&Number.isSafeInteger(w.offset+w.bytes)&&w.shape.every(positive)&&
      w.address===identity({sha256:w.source,offset:w.offset,bytes:w.bytes}),'Invalid tensor identity');
    const record=Object.freeze({...w,shape:Object.freeze([...w.shape])});
    inventory.set(w.name,record);
  }
  function bind(build,parameters,prefix='',aliases={}){
    if(!programs.has(build))programs.set(build,build().specialize(contraction,laws));
    const graph=programs.get(build),{program}=graph;
    const weights=new Map(),shared=new Set(Object.keys(aliases));
    for(const {role} of program.ports){
      const alias=shared.delete(role),name=alias?aliases[role]:prefix+role;
      const w=inventory.get(name);
      check(w,'Missing tensor '+name);
      check(!uses.has(name)||alias&&uses.get(name)==='shared','Undeclared tensor reuse '+name);
      uses.set(name,alias?'shared':'exclusive');
      weights.set(role,{...w,extent:read.extent,read:(at,n,target)=>{
        check(Number.isSafeInteger(at)&&at>=0&&positive(n)&&at<=w.bytes-n,'Invalid tensor span');
        return read(w,at,n,target);
      }});
    }
    check(!shared.size,'Unknown shared port');
    const {initial,edges}=frontier(program,parameters);
    const stage=bindTransition(graph,{...parameters,initial},weights);
    const addresses=Object.freeze([...weights.values()].map(w=>w.address));
    const width=program.inputs[0].axes.reduce((n,a)=>n*parameters[graph.axes[program.axisOrder[a]]],1);
    const {definition}=program;
    // A pure suffix may be evaluated at a new local origin. State, root
    // indices, dynamic axes and positional coefficients forbid that move.
    const contextual=program.inputs.length!==1||edges.length!==0||
      program.axisOrder.some(i=>graph.axes[i]==='visible'||!positive(parameters[graph.axes[i]]))||
      program.plan.some(op=>{
        const {primitive,attrs,arithmetic}=JSON.parse(op.meaning);
        return planeDomain(primitive,attrs,parameters,arithmetic)?.key!==undefined;
      });
    instances.push(Object.freeze({stage,addresses,edges,width,definition,contextual}));
    layout.push(Object.freeze({prefix,definition,binding:stage.binding,ports:weights.size}));
    return instances.at(-1);
  }
  function defer(test){
    for(const name of inventory.keys())if(test(name)){
      check(!uses.has(name),'Conflicting tensor lifetime');
      uses.set(name,'deferred');
      deferred.push(name);
    }
  }
  const result=declare({bind,defer,shape:name=>inventory.get(name)?.shape});
  const missing=[...inventory.keys()].filter(name=>!uses.has(name));
  check(!missing.length,'Unbound tensors '+missing.join(', '));
  return Object.freeze({result,layout:Object.freeze(layout),
    instances:Object.freeze(instances),deferred:Object.freeze(deferred)});
}

export function bindSequence(operands,read,contraction,laws,declare){
  const {instances,layout,deferred,result:decision}=bindStages(operands,read,contraction,laws,api=>{
    const vocab=declare(api);
    return api.bind(greedySelection,{vocab,item:1});
  });
  const stages=instances.map(i=>i.stage);
  const end=instances.indexOf(decision);
  const logits=compose(stages.slice(0,end)),greedy=compose(stages);
  // Even a stateless sequence must consume its input. The longest
  // independent suffix is compiled only when a consumer requests it.
  let split;
  function partition(){
    const boundary=Math.max(1,instances.findLastIndex(i=>i.contextual)+1);
    check(boundary<=end,'Causal decision requires its own successor');
    const hidden=boundary===end?logits:compose(stages.slice(0,boundary));
    const scores=boundary===end?null:compose(stages.slice(boundary,end));
    const selection=compose([decision.stage]);
    const readout=scores?compose(stages.slice(boundary)):selection;
    const relation=identity({sequence:greedy.binding,hidden:hidden.binding,
      scores:scores?.binding??null,selection:selection.binding});
    return Object.freeze({boundary,hidden,scores,selection,readout,relation});
  }
  return Object.freeze({logits,greedy,layout,instances,deferred,
    get partition(){return split??=partition();}});
}
