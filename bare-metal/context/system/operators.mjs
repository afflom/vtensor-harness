// Typed capabilities exported by the linked kernels. Composition and
// observation selection belong to the model. State handles are linear.
import assert from 'node:assert/strict';
import {lower} from './workloads.mjs';

import {indexed} from './indexed.mjs';

export function link(models, provider, selections, registry) {
  assert.ok(Object.hasOwn(registry,provider),'unknown provider');
  const abi=registry[provider], programs=new Map();
  for(const name of selections) {
    assert.ok(Object.hasOwn(models,name),'unbound workload');
    const plans=lower(models[name],abi);
    if(abi.entries) {
      assert.ok(Object.hasOwn(abi.entries,name),'unknown provider entry');
      assert.deepEqual([...plans.keys()].sort(),Object.keys(abi.entries[name].outputs).sort(),
        'incomplete provider entry');
    }
    for(const [key,plan] of plans) {
      assert.ok(!programs.has(key),'ambiguous observation');
      const entry=abi.entries ? abi.entries[name] : abi.frame;
      assert.deepEqual(plan.inputs,entry.inputs,'wrong provider inputs');
      assert.equal(plan.root,abi.entries ? entry.outputs[key] : entry.output,'wrong provider result');
      programs.set(key,plan);
    }
  }
  assert.ok(programs.size,'empty workload');
  return programs;
}

// Only trusted ABI symbols become Rust identifiers. Diskless model names are
// metadata and never interpolated into a macro definition.
export function emit(symbol,plan) {
  return 'macro_rules! '+symbol+plan.source;
}
import {framePlan} from './frames.mjs';
export function frameABI(execution,kappa,grant) {
  assert.deepEqual(Object.keys(execution).sort(),['capability','compilation','frame','indexed','provider','workloads'],
    'unknown execution definition');
  const {frame,indexed:forms}=execution;
  const plan=framePlan(frame,grant);
  const operations=Object.create(null);
  for(const [name,def] of Object.entries(forms)) {
    const fold=indexed(def,grant.precision,kappa);
    const args=def.ports.map(([,type,mode,shape])=>{
      if(type==='i8' && mode==='read' && shape.length===1)return 'samples';
      if(type==='i64' && mode==='atomic' && shape.length===1)return 'shared';
      assert.ok(mode==='value'&&['i64','i128'].includes(type),'unsupported frame input');
      return type==='i128'?'integer':'word';
    });
    assert.ok(['i128','i64'].includes(fold.type),'unsupported frame output');
    const cursor=plan.root.op==='observe'&&args.every(t=>t==='samples')&&
      def.axes.length===1&&def.axes[0][1].length===1
      ?indexed(def,grant.precision,kappa,{cursor:true}):null;
    operations[name]={cursor,args,returns:[fold.type==='i128'?'integer':'word'],pure:true,fold};
  }
  const types=['samples','integer','word','shared'];
  const used=new Set(Object.values(execution.workloads).flatMap(graph=>graph.nodes.map(row=>row[1])));
  assert.deepEqual([...used].sort(),Object.keys(operations).sort(),'unresolved indexed operation');
  const abi={frame:plan.signature,plan,copy:types,types,operations};
  for(const name of Object.keys(execution.workloads))link(execution.workloads,'frame',[name],{frame:abi});
  return abi;
}

// A direct observer owns one input. All its sample ports therefore refer
// to the same ordered extent. A reducer requiring a computed scalar input
// cannot in general start until that scalar is known. Its span stays live.
function orderedInput(plan,abi) {
  assert.deepEqual(plan.inputs,['samples']);
  const definitions=new Set(), initial=[],updates=[],final=[];
  const checked=expr=>expr+'.ok_or("numerical overflow")?';
  for(const {op,operands,ids} of plan.bindings) {
    const {cursor,args,fold}=abi.operations[op];
    assert.equal(ids.length,1);
    const [id]=ids;
    if(!args.includes('samples')){
      definitions.add(fold.source);
      final.push('let '+id+'='+checked(fold.symbol+'('+operands.join(',')+')')+';');
      continue;
    }
    if(!cursor)return {access:'retained'};
    assert.equal(new Set(operands).size,1,'distinct sample identities');
    definitions.add(cursor.source);
    const symbol=cursor.symbol;
    if(cursor.step){
      initial.push('let mut '+id+'='+checked(symbol+'_seed(count)')+';');
      updates.push(id+'='+checked(symbol+'_next(count,'+id+',sample)')+';');
    }
    final.push('let '+id+'='+checked(symbol+'_finish(count'+(cursor.step?','+id:'')+')')+';');
  }
  // Even a dimension-only observation consumes the entire ordered input.
  // Publication happens outside this closure after frame settlement.
  const body=[...definitions,'macro_rules! observe { ($host:ident,$count:expr,$read:expr) => {{',
    "(|| -> Result<_, &'static str> {",'let count=$count;','let mut read=$read;',...initial,
    'for _ in 0..count {','let sample=read()?;',...updates,'}',...final,
    'Ok('+plan.answer+')})()','}}; }'].join('\n');
  return {access:'cursor',body};
}

export function frameProgram(models,provider,name,observation,registry) {
  assert.ok(Object.hasOwn(registry,provider) && registry[provider].frame,
    'provider has no diskless frame interface');
  const abi=registry[provider];
  const plan=link(models,provider,[name],registry).get(observation);
  assert.ok(plan,'unbound observation');
  const transport=structuredClone(abi.plan);
  if(transport.root.op==='observe'){
    const resolved=orderedInput(plan,abi);
    transport.root.access=resolved.access;
    if(resolved.access==='cursor')return {body:resolved.body,transport};
    assert.equal(resolved.access,'retained');
  }
  const sources=new Set(plan.calls.map(op=>abi.operations[op].fold.source));
  return {body:[...sources,emit('observe',plan)].join('\n'),transport};
}
