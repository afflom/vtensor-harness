// Compile an indexed observation before any physical extent is bound.
// Binding names disappear. Port order, source coordinates, precision,
// recurrence direction and exclusive state survive in the program identity.
import {identity,compileIntent} from '../../src/prism/intent.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import {compile} from './compile.mjs';

function check(test,why){if(!test)throw Error(why);}
const compiled=new WeakMap();
const name=x=>typeof x==='string'&&x.length;
const unique=xs=>Array.isArray(xs)&&new Set(xs).size===xs.length;
const same=(xs,ys)=>xs.length===ys.length&&xs.every((x,i)=>x===ys[i]);
const modes=new Set(['immutable','state','seed']);

// A schedule is legal when every producer runs once per point of its
// support. Nested supports can share one traversal, incomparable supports
// need separate regions. Never silently broadcast a producer across an
// unrelated dimension. All ordered reductions retain the declared order.
export function demand({axes,sources,instructions,nodes,observations,...extra}){
  check(!Object.keys(extra).length&&unique(axes)&&axes.every(name),'Invalid axes');
  check(Array.isArray(sources)&&Array.isArray(observations)&&observations.length,'Missing observation');
  const values=new Map(),bindings=new Map(),definitions=new Map(),steps=[];
  function indices(keys){
    check(unique(keys)&&keys.every(k=>axes.includes(k)),'Unbound coordinate');
    return keys.map(k=>axes.indexOf(k));
  }
  const ports=sources.map(([label,type,mode,shape,...rest],slot)=>{
    check(name(label)&&name(type)&&!bindings.has(label)&&modes.has(mode)&&!rest.length,'Invalid source');
    const source={slot,type,mode,axes:indices(shape)};
    const key=identity(source);
    values.set(key,source);bindings.set(label,key);
    return source;
  });
  const expressions=Object.entries(nodes).map(([id,expr])=>{
    check(name(id)&&!bindings.has(id)&&Array.isArray(expr),'Invalid producer');
    const [operation,...args]=expr;
    check(name(operation)&&Object.hasOwn(instructions,operation),'Unknown operation');
    const {inputs,output,law,reduce=false,...other}=instructions[operation];
    check(!Object.keys(other).length&&name(output)&&isLabel(6,law)&&typeof reduce==='boolean','Missing numerical contract');
    const bound=reduce?indices(args.shift()):[];
    check(!reduce||bound.length,'Empty reduction');
    const spec={inputs,output,law,bound};
    const semantics=identity(spec);
    definitions.set(semantics,spec);
    return {id,operation,semantics,inputs:args};
  });
  const outputs=observations.map(([id])=>id);
  const intent=compileIntent({nodes:expressions,outputs},Object.fromEntries(bindings),identity({ports}));
  // Require the whole disclosure to be accounted for, including redundant
  // definitions that collapse to one identity and disconnected cycles.
  const edges=new Map(expressions.map(e=>[e.id,e.inputs]));
  const pending=[...outputs],live=new Set();
  while(pending.length){
    const id=pending.pop();
    if(live.has(id))continue;
    live.add(id);
    for(const arg of edges.get(id)??[])pending.push(arg);
  }
  check(live.size===ports.length+expressions.length,'Unreachable producer');
  const ref=x=>Object.hasOwn(x,'slot')?{slot:x.slot}:{step:x.step};
  for(const {key,operation:op,semantics,operands:keys} of intent.steps){
    const {inputs,output:type,law,bound}=definitions.get(semantics);
    const operands=keys.map(k=>values.get(k));
    check(same(inputs,operands.map(x=>x.type)),'Incompatible operand');
    const support=new Set(operands.flatMap(x=>x.axes));
    for(const i of bound)check(support.delete(i),'Unbound reduction');
    const node={step:steps.length,op,law,type,args:operands.map(ref),bound,axes:[...support].sort((a,b)=>a-b)};
    values.set(key,node);steps.push(node);
  }
  const roots=observations.map(([,type,shape,...rest],i)=>{
    const result=values.get(intent.results[i]),write=indices(shape);
    check(!rest.length&&type===result.type&&Object.hasOwn(result,'step')&&
      same([...write].sort((a,b)=>a-b),result.axes),'Incomplete output');
    return {step:result.step,write};
  });
  check(new Set(ports.flatMap(x=>x.axes)).size===axes.length,'Unused index');
  const schedule=[],reads=[],release=steps.map(()=>[]);
  const last=new Map();
  for(const {step,args,axes,bound} of steps){
    for(const [port,arg] of args.entries()){
      if(Object.hasOwn(arg,'step'))last.set(arg.step,step);
      else if(ports[arg.slot].mode==='immutable')reads.push({step,port,slot:arg.slot});
    }
    const prior=schedule.at(-1);
    if(prior&&!bound.length&&prior.axes.every(i=>axes.includes(i))){
      prior.axes.push(...axes.filter(i=>!prior.axes.includes(i)));
      prior.steps.push(step);
    }else schedule.push({axes:[...axes],steps:[step]});
  }
  for(const {step} of roots)last.delete(step);
  for(const [value,step] of last)release[step].push(value);
  const manifest={intent:intent.key,ports,steps,roots,schedule,release,reads};
  const plan={key:identity(manifest),manifest};
  compiled.set(plan,plan.key);
  return plan;
}

// Each instantiated source supplies its own physical lease and permission.
// Materialization is shared only if the entire physical view agrees.
// The dependency evidence is obtained for each ordered occurrence.
export function bindDemand(plan,invocation,bindings,evidence){
  check(compiled.has(plan),'Uncompiled demand');
  const {key,manifest}=plan;
  check(compiled.get(plan)===key&&identity(manifest)===key,'Changed demand');
  check(isLabel(6,invocation),'Unbound invocation');
  const views=new Map();
  return compile(manifest.reads.map(({step,slot,port})=>{
    const consumer=identity({key,invocation,step});
    if(!views.has(slot))views.set(slot,{...bindings(slot)});
    const {operand,representation,authority,lease}=views.get(slot);
    return {consumer,port,operand,representation,authority,lease,access:'immutable',
      requires:evidence({consumer,step,port,slot})};
  }));
}

// Project a closed recurrence onto independent workers. Coordinates live
// across the reduction, but never across two successive worker assignments.
// A sink may discharge part of an output at a join. Its logical shape and
// the shape of the escaped value stay independent of that grant.
export function residence(plan,partition){
  check(compiled.has(plan),'Uncompiled demand');
  const {key,manifest}=plan;
  check(compiled.get(plan)===key&&identity(manifest)===key,'Changed demand');
  const {ports,steps,roots,reads}=manifest;
  check(unique(partition)&&partition.length,'Missing partition');
  const bound=new Set(steps.flatMap(s=>s.bound));
  const independent=new Set(roots.flatMap(r=>r.write));
  check(partition.every(i=>independent.has(i)&&!bound.has(i)),'Ordered worker partition');
  for(const {write} of roots)
    check(partition.every(i=>write.includes(i)),'Aliased output');
  const carriers=[],lifetimes=[];
  for(const port of ports){
    const uses=steps.filter(s=>s.args.some(a=>a.slot===port.slot));
    const consumers=uses.map(s=>s.step);
    if(port.mode==='state'){
      check(partition.every(i=>port.axes.includes(i))&&port.axes.every(i=>independent.has(i)),'Aliased carry');
      check(uses.length===1&&uses[0].args.filter(a=>a.slot===port.slot).length===1,'Ambiguous state update');
      const reductions=steps.filter(s=>s.bound.length&&s.args.some(a=>a.step===uses[0].step));
      check(reductions.length===1,'Unclosed carry');
      const [fold]=reductions;
      check(steps.filter(s=>s.args.some(a=>a.step===uses[0].step)).length===1&&
        !roots.some(r=>r.step===uses[0].step),'Escaping update');
      check(same(fold.axes,[...port.axes].sort((a,b)=>a-b)),'Changed state domain');
      carriers.push({slot:port.slot,update:uses[0].step,settle:fold.step,
        private:port.axes.filter(i=>!partition.includes(i)),ordered:fold.bound});
    }
    lifetimes.push({slot:port.slot,consumers,first:consumers[0],last:consumers.at(-1)});
  }
  const products=roots.map(({step,write})=>({step,shape:write}));
  const demandAxes=steps.map(step=>new Set(step.axes));
  for(const step of steps.toReversed())for(const {step:input} of step.args){
    if(input===undefined)continue;
    for(const axis of demandAxes[step.step])demandAxes[input].add(axis);
  }
  const operands=reads.map(({slot,step,port})=>({slot,step,port,shape:ports[slot].axes,
    sharedOver:[...demandAxes[step]].sort((a,b)=>a-b).filter(a=>!ports[slot].axes.includes(a))}));
  // The outer assignment owns the joined output. A transport resides at
  // the first scope that binds all of its partition coordinates. Sources
  // independent of that partition are borrowed around the entire region.
  const scopes=Array.from({length:partition.length+1},(_,i)=>({
    axes:partition.slice(0,i),borrow:[],drain:[]
  }));
  for(const {slot} of lifetimes){
    const port=ports[slot];
    if(port.mode!=='immutable')continue;
    const depth=Math.max(0,...port.axes.map(a=>partition.indexOf(a)+1));
    scopes[depth].borrow.push(slot);
    scopes[depth].drain.unshift(slot);
  }
  const region={program:key,partition:[...partition],operands,carriers,products,lifetimes,scopes};
  compiled.set(region,identity(region));
  return region;
}

// The binding implements physical instructions. The indexed supports
// determine their nesting, lexical visibility and release order. A backend
// may fuse the entire per-coordinate expression, never reorder its leaves.
export function realize(plan,binding){
  check(compiled.get(plan)===identity(plan),'Unverified region');
  const {scopes,carriers,products}=plan;
  function region(level){
    const {axes,borrow,drain}=scopes[level];
    check(same([...borrow].reverse(),drain),'Non-lexical release');
    const inside=level+1<scopes.length?region(level+1):
      binding.parallel(axes,carriers,binding.evaluate(plan),binding.publish(products));
    return borrow.reduceRight((body,slot)=>binding.lend(slot,axes,body),inside);
  }
  return region(0);
}
