// Independent inverse of a closed worker region. Use the admitted
// observation and the captured program. No compiler imports.
import assert from 'node:assert/strict';

export function executionFlow(bind,hash,decoder,receipt,inventory,prior){
  const rule=decoder.execution.equivalence.substitutions.execution;
  assert.deepEqual(rule,receipt.witness.execution);
  const {domain,adapter,unit,current,projection}=rule;
  assert.equal(receipt.artifacts[adapter],current);
  assert.equal(receipt.artifacts[unit],projection);
  assert.equal(inventory.execution.address,projection);
  const {graph,plan,region,kernel}=domain;
  assert.equal(hash(graph),plan.program);
  const spec=decoder.execution.contractions;
  const {outer,ordered,independent,write}=spec.traversal;
  const axes=[...outer,...ordered,...independent];
  const shape=keys=>keys.map(k=>{
    const i=axes.indexOf(k);assert(i>=0);return i;
  });
  assert.deepEqual(plan.partition,shape(outer));
  const defs=new Map();
  const sources={coefficient:spec.coefficient.slice(1),input:spec.input.slice(1),
    initial:spec.accumulator,previous:spec.accumulator};
  const roles=['coefficient','input','previous','initial'];
  const sourceIds=graph.ports.map(({slot,axes,mode,type},i)=>{
    const role=roles[i];
    assert.equal(slot,i);
    assert.deepEqual(axes,shape(sources[role]));
    assert.equal(mode,['immutable','immutable','state','seed'][i]);
    defs.set(role,{slot});
    return bind('execution.source.'+i,{axes,mode,type,kernel},[prior]);
  });
  assert.equal(graph.ports.length,roles.length);
  // Reconstruct the addressed expression from the model, independently
  // of the compiler's slot numbering and memoization implementation.
  const types={prepare:[['bytes'],'basis'],advance:[['basis','state','packet'],'successor'],
    fold:[['seed','successor'],'settled'],finish:[['settled'],'scalar']};
  const outputs=['bytes','packet','state','seed'];
  assert.deepEqual(graph.ports.map(v=>v.type),outputs);
  const ports=graph.ports.map(hash),context=hash({ports:graph.ports});
  const identities=[],ids=[],visits=[],reads=[],last=new Map();
  const root=bind('execution.authority',{current,projection,plan,kernel},[prior,...sourceIds]);
  function visit(name){
    if(defs.has(name))return defs.get(name);
    assert(!visits.includes(name));
    visits.push(name);
    const [op,...args]=spec.flow.producers[name];
    const bound=op==='fold'?shape([args.shift()]):[];
    const inputs=args.map(visit);
    const step=ids.length,node=graph.steps[step];
    assert.deepEqual([node.step,node.op,node.args,node.bound],[step,op,inputs,bound]);
    const law=hash([op,['advance','finish'].includes(op)?spec.equations:spec.settlement]);
    assert.equal(node.law,law);
    const [expected,output]=types[op];
    assert.equal(node.type,output);
    const lookup=({slot,step})=>slot===undefined?graph.steps[step]:graph.ports[slot];
    assert.deepEqual(inputs.map(x=>lookup(x).type),expected);
    const semantics=hash({inputs:expected,output,law,bound});
    const operands=inputs.map(({slot,step:i})=>slot===undefined?identities[i]:ports[slot]);
    identities.push(hash({operation:op,semantics,operands,prior:context}));
    const deps=inputs.map(({slot,step:child},port)=>{
      if(slot===undefined){
        assert(child<step);
        last.set(child,step);
        return ids[child];
      }
      if(graph.ports[slot].mode==='immutable')reads.push({step,port,slot});
      return sourceIds[slot];
    });
    const support=new Set(inputs.flatMap(({slot,step})=>
      (slot===undefined?graph.steps[step]:graph.ports[slot]).axes));
    for(const k of bound)assert(support.delete(k));
    assert.deepEqual(node.axes,[...support].sort((a,b)=>a-b));
    ids.push(bind('execution.step.'+step,node,[root,...new Set(deps)]));
    defs.set(name,{step});
    return {step};
  }
  const result=visit(spec.flow.observation);
  assert.equal(ids.length,graph.steps.length);
  assert.equal(visits.length,Object.keys(spec.flow.producers).length);
  assert.deepEqual(graph.roots,[{...result,write:shape(write)}]);
  assert.deepEqual(graph.reads,reads);
  assert.equal(graph.intent,hash({prior:context,results:[identities[result.step]]}));
  assert.deepEqual(plan.lifetimes,graph.ports.map(({slot})=>{
    const consumers=graph.steps.filter(s=>s.args.some(a=>a.slot===slot)).map(s=>s.step);
    return {slot,consumers,first:consumers[0],last:consumers.at(-1)};
  }));
  // In this ABI the complete product support is the Cartesian product of
  // the result and the ordered reduction. Each source omits the axes
  // across which a single resolution is shared.
  const support=shape(axes);
  assert.deepEqual(plan.operands,reads.map(use=>{
    const source=graph.ports[use.slot];
    return {...use,shape:source.axes,sharedOver:support.filter(a=>!source.axes.includes(a))};
  }));
  const release=ids.map(()=>[]);
  for(const [producer,consumer] of last)release[consumer].push(producer);
  assert.deepEqual(release,graph.release);
  assert.deepEqual(plan.carriers,[{slot:roles.indexOf('previous'),update:graph.steps.find(s=>s.op==='advance').step,
    settle:graph.steps.find(s=>s.op==='fold').step,private:shape(independent),ordered:shape(ordered)}]);
  assert.deepEqual(plan.products,[{...result,shape:shape(write)}]);
  const visible=shape(outer);
  const lends=graph.ports.filter(p=>p.mode==='immutable').sort((a,b)=>
    a.axes.filter(i=>visible.includes(i)).length-b.axes.filter(i=>visible.includes(i)).length);
  assert.deepEqual(plan.scopes,lends.map(({slot,axes})=>({
    axes:axes.filter(i=>visible.includes(i)),borrow:[slot],drain:[slot]
  })));
  const fold=graph.steps.find(s=>s.op==='fold').step;
  const positions=ids.map((_,i)=>i);
  assert.deepEqual(graph.schedule,[
    {axes:support,steps:positions.slice(0,fold)},
    {axes:shape([...outer,...independent]),steps:positions.slice(fold)}
  ]);
  let scope=region;
  for(const {slot,axes} of lends){
    assert.deepEqual([scope.borrow,scope.release,scope.axes],[slot,slot,axes.filter(i=>visible.includes(i))]);
    scope=scope.body;
  }
  assert.deepEqual(scope,{fork:visible,states:plan.carriers,body:graph.schedule,join:visible,publish:plan.products});
  const order=graph.schedule.flatMap(g=>g.steps);
  assert.deepEqual(order,ids.map((_,i)=>i));
  return bind('execution.join',{region,release},[ids[result.step]]);
}

// Control calls delimit the effects inherited by a numerically identical
// worker. Fewer calls are possible. A new callee requires its own evidence.
export function workerFlow(bind,decoder,comparison,control,current,predecessor){
  assert.equal(current.decoder,decoder.modelKappa);
  assert.equal(current.firmware,comparison.candidate.firmware);
  assert.equal(control.firmware,comparison.previous.firmware);
  function resolve(image){
    const laws=new Map();
    for(const row of image.workers){
      const {reduction,calls}=row;
      assert(Object.hasOwn(decoder.execution.contractions.equations,reduction));
      const law=laws.get(reduction)??{count:0,targets:new Set()};
      ++law.count;
      for(const [target,count] of Object.entries(calls)){
        assert(target&&Number.isSafeInteger(count)&&count>0&&count<=row.instructions);
        law.targets.add(target);
      }
      laws.set(reduction,law);
    }
    assert.deepEqual([...laws.keys()].sort(),Object.keys(decoder.execution.contractions.equations).sort());
    return laws;
  }
  const old=resolve(control),active=resolve(current);
  const source=bind('execution.control',control,[predecessor]);
  const kernels=[];
  for(const [i,reduction] of [...active.keys()].sort().entries()){
    const expected=old.get(reduction),actual=active.get(reduction);
    assert.equal(expected.count,actual.count);
    assert([...actual.targets].every(t=>expected.targets.has(t)),'unbound direct callee');
    kernels.push(bind('execution.kernel.'+i,{firmware:current.firmware,
      workers:current.workers.filter(w=>w.reduction===reduction)},[source]));
  }
  return bind('execution.link',current.decoder,kernels);
}
