// A producer and the projections of its value have separate identities.
// Numerical equivalence may merge producers. Every demanded result still
// contributes its own dependencies, including at different consuming ports.
import {compileIntent,identity} from '../../src/prism/intent.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';

function require(test,reason){if(!test)throw Error(reason);}
const distinct=values=>[...new Set(values)];

export function observe({sources,producers,roots,copy}){
  const copyable=new Set(copy), ports=new Map();
  const declare=(key,type,owner,index)=>{
    require(typeof key==='string'&&key.length&&!ports.has(key),'multiple definitions');
    require(typeof type==='string'&&type.length,'unknown type');
    ports.set(key,{type,owner,index});
  };
  const sourceTypes=sources.map(([name,type],index)=>{
    declare(name,type,null,index);
    return {type,copy:copyable.has(type)};
  });
  const context=identity(sourceTypes);
  const ref=key=>'value.'+key;
  const bindings=Object.fromEntries(sources.map(([name],index)=>[ref(name),identity({context,index})]));
  for(const node of producers){
    const {results,signature:{args,returns},inputs}=node;
    require(results.length>0&&results.length===returns.length,'result arity');
    require(inputs.length===args.length,'argument arity');
    results.forEach((key,i)=>declare(key,returns[i],node,i));
  }
  const port=key=>{
    require(ports.has(key),'unbound dependency');
    return ports.get(key);
  };
  for(const {inputs,signature} of producers)
    inputs.forEach((key,i)=>require(port(key).type===signature.args[i],'incompatible port'));

  // Resolve each occurrence before quotienting. The temporary symbols
  // used to recover this order never enter the emitted relation. A state
  // prefix therefore retains its identity when a new result extends it.
  const occurrences=new Map(),pending=[...roots],used=new Set(),linear=new Set();
  require(pending.length,'missing observation');
  for(const key of pending){
    const {owner,type}=port(key);
    if(used.has(key)&&!copyable.has(type))linear.add(key);
    used.add(key);
    if(!owner||occurrences.has(owner))continue;
    occurrences.set(owner,occurrences.size);
    for(const input of owner.inputs)pending.push(input);
  }
  for(const [name,type] of sources)
    require(used.has(name)||copyable.has(type),'linear input without observation');
  const tuple=n=>'tuple.'+n;
  const positions=new Map(),disclosed=[];
  function project(list,id,node,semantics,inputs){
    list.push({id,operation:'produce',semantics,inputs});
    node.results.forEach((name,i)=>{
      if(!used.has(name))return;
      const address=identity({semantics,index:i});
      list.push({id:ref(name),operation:'select',semantics:address,inputs:[id]});
    });
  }
  for(const [node,n] of occurrences){
    const key=identity({n});
    positions.set(key,node);
    project(disclosed,tuple(n),node,key,node.inputs.map(ref));
  }
  const compile=nodes=>compileIntent({nodes,outputs:roots.map(ref)},bindings,context);
  let order;
  try{order=compile(disclosed).steps;}
  catch(error){
    if(error.message.startsWith('Cyclic computational dependency'))throw Error('cyclic dependency',{cause:error});
    throw error;
  }
  require(!linear.size,'multiple owners for linear value');
  const nodes=[],operations=new Map(),selectors=new Map(),fences=new Set();
  let previous=null;
  for(const encounter of order){
    if(encounter.operation!=='produce')continue;
    const node=positions.get(encounter.semantics);
    const {operation,signature,inputs,results}=node;
    const {args,returns,grants,pure,fallible,law,authority,passive,checked}=signature;
    require(typeof operation==='string'&&operation.length,'unbound operation');
    if(law!==undefined)require(isLabel(6,law),'unverified numerical law');
    const shared=pure===true&&!fallible&&[...args,...returns].every(t=>copyable.has(t));
    const relation={definition:law===undefined?{operation}:{law},args,returns,
      copy:returns.map(t=>copyable.has(t)),effect:!shared,
      outcome:checked?'checked':fallible?'result':'total',grants:grants??null,
      authority:authority??operation,passive:passive??[]};
    const semantics=identity(relation);
    if(!operations.has(semantics))operations.set(semantics,node);
    const id=tuple(occurrences.get(node));
    const argsRef=inputs.map(ref);
    if(!shared){
      // The effect predecessor participates in identity and readiness,
      // but is never passed as a numerical argument to the ABI.
      if(previous!==null)argsRef.push(previous);
      previous=id;
      fences.add(semantics);
    }
    project(nodes,id,node,semantics,argsRef);
    results.forEach((_,index)=>selectors.set(identity({semantics,index}),index));
  }
  const graph=compile(nodes);
  const slots=new Map(sources.map(([name],index)=>[bindings[ref(name)],index]));
  const definitions=new Map(),users=new Map(),steps=[];
  let serial=sources.length;
  function slot(address){
    require(slots.has(address),'unresolved value');
    return slots.get(address);
  }
  function consume(value,step,index){
    if(!users.has(value))users.set(value,[]);
    users.get(value).push({step,index});
    return value;
  }
  let effect=null;
  for(const {key,operation,semantics,operands} of graph.steps){
    if(operation==='select'){
      const producer=definitions.get(operands[0]);
      slots.set(key,producer.results[selectors.get(semantics)]);
      continue;
    }
    const node=operations.get(semantics);
    const chained=fences.has(semantics);
    const after=chained?effect:null;
    const args=operands.slice(0,node.inputs.length);
    require(operands.length===args.length+(after===null?0:1),'invalid effect chain');
    if(after!==null)require(operands.at(-1)===steps[after].key,'reordered effect');
    if(chained)effect=steps.length;
    const step={key,after,operation:node.operation,inputs:args.map((op,i)=>consume(slot(op),steps.length,i)),
      results:node.results.map(()=>serial++)};
    steps.push(step);
    definitions.set(key,step);
  }
  const outputs=graph.results.map((op,i)=>consume(slot(op),steps.length,i));
  // Only now is the demanded subset of each tuple known. A later selector
  // may disclose a previously unseen member of a shared producer.
  const lifetimes=Array.from({length:serial},(_,i)=>users.get(i)??[]);
  for(const step of steps){
    step.indices=step.results.flatMap((id,i)=>users.has(id)?[i]:[]);
    require(step.indices.length,'undemanded invocation');
  }
  const manifest={intent:graph.key,steps,outputs,lifetimes};
  return {key:identity(manifest),manifest,used,producers:[...occurrences.keys()],types:roots.map(r=>port(r).type)};
}

export function rights(indices,signature){
  const grants=indices.map(i=>{
    require(Object.hasOwn(signature.grants,i),'missing operand contract');
    return signature.grants[i];
  });
  return {reads:distinct(grants.flatMap(g=>g.reads)),invokes:distinct(grants.flatMap(g=>g.invokes))};
}
