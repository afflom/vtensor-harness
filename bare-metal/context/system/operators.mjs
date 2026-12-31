// Typed capabilities exported by the linked kernels. Composition and
// observation selection belong to the model. State handles are linear.
import assert from 'node:assert/strict';
import {lower} from './workloads.mjs';

const action=(args,...returns)=>({args,returns});
import {indexed} from './indexed.mjs';
// The kernel ABI declares logical inputs by result type, independently of
// names in the graph, layer number, logical offsets and the transport layout.
// A scoped receiver lives for one call. The compiler builds its set at link time.
const decoder={
  receiver(reads) {
    const ports=reads.map(p=>'Port::'+p).join(',');
    return 'Layer(($host).0,($host).1,const { &WorkingSet::new(&['+ports+']) })';
  },
  // Named entry points invoked by the decoder. The model chooses the
  // dependency graph. The ABI specifies what each caller can consume.
  entries:{
    stage:{inputs:['stage'],outputs:{state_only:'updated',stage_output:'unit'}},
    expert:{inputs:['expert'],outputs:{expert_output:'batch'}}
  },
  types:['stage','prepared','updated','attentionInput','attentionValues','attentionGates',
    'residual','target','feedInput','feedGates','terms','expert','gate','up','operand','activated','batch','unit'],copy:[],
  operations:{
    prepare_attention:action(['stage'],'prepared','attentionInput','attentionGates'),
    advance_state:action(['prepared','attentionInput'],'updated','attentionValues'),
    apply_attention:action(['updated','attentionValues','attentionGates'],'residual'),
    prepare_feed:action(['residual'],'target','feedInput','feedGates'),
    feed:action(['feedInput'],'terms'),
    apply_feed:action(['target','terms','feedGates'],'unit'),
    paired_projection:action(['expert'],'gate','up','operand'),
    gated_product:action(['gate','up'],'activated'),
    down_projection:action(['operand','activated'],'batch')
  }
};
export function decoderABI(relations) {
  const results=new Set(Object.values(decoder.operations).flatMap(op=>op.returns));
  const reads=Object.fromEntries([...results].map(k=>[k,[]]));
  for(const [type,roles] of Object.entries(relations.reads)) {
    assert.ok(results.has(type),'unbound result edge');
    reads[type]=roles;
  }
  return {...decoder,reads};
}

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
function emit(symbol,plan) {
  return 'macro_rules! '+symbol+plan.source;
}
export function decoderPrograms(models,relations) {
  const abi=decoderABI(relations);
  return link(models,'decoder',Object.keys(abi.entries),{decoder:abi});
}
// The outer mixture owns the nested expert demand. Bind the same rights
// for address planning and for execution before consulting any storage.
export function footprint(programs,entry) {
  const reads=new Set();
  for(const call of programs.get(entry).accesses) {
    for(const role of call.reads) reads.add(role);
    if(call.live.includes('terms'))
      for(const role of footprint(programs,'expert_output')) reads.add(role);
  }
  return [...reads].sort();
}
// Selection is a property of a consumer, not a tensor's shape or encoding.
// The index key normalizer runs only when a group closes. Query operands
// enter only after sparse selection starts. Expert offsets are strided.
export function sharedRuns(programs,bindings,page,relations) {
  const {boundaries}=relations, conditional=new Set(relations.conditional);
  assert.ok(Number.isSafeInteger(page) && page>0,'invalid page size');
  const live=new Set([...footprint(programs,'stage_output'),...boundaries.HEAD,
    ...boundaries.PREDICT,...boundaries.EMBED]);
  const ranges=[];
  for(const [role,start,size,count,pitch] of bindings) {
    assert.ok(live.has(role),'operand outside decoder');
    assert.ok([start,size,count,pitch,start+size].every(Number.isSafeInteger)
      && start>=0 && size>0 && count>0 && pitch>=0
      && (count===1 || pitch>0),'invalid binding');
    if(pitch || conditional.has(role)) continue;
    ranges.push([Math.floor(start/page),Math.ceil((start+size)/page)]);
  }
  const runs=[];
  for(const [first,end] of ranges.sort(([a],[b])=>a-b)) {
    const prior=runs.at(-1);
    if(prior && first<=prior[1]) prior[1]=Math.max(prior[1],end);
    else runs.push([first,end]);
  }
  return runs;
}
export function emitDecoder(programs,ports,{boundaries,groups,inputs}) {
  const observed=new Set([...programs.values()].flatMap(p=>p.accesses.flatMap(a=>a.reads)));
  for(const port of Object.values(boundaries).flat()) observed.add(port);
  assert.deepEqual([...observed].sort(),[...ports].sort(),'working set differs from linked ports');
  const constants=Object.entries({...boundaries,EXPERT_INPUT:footprint(programs,'expert_output')}).map(([name,roles])=>
    'const '+name+': &WorkingSet = &WorkingSet::new(&['+roles.map(r=>'Port::'+r).join(',')+']);');
  for(const [key,roles] of Object.entries({...groups,head:boundaries.HEAD})) {
    assert.match(key,/^[a-z_]+$/);
    assert.ok(roles.every(role=>observed.has(role)));
    constants.push('const '+key.toUpperCase()+'_PORTS:[Port;'+roles.length+']=['+
      roles.map(role=>'Port::'+role).join(',')+'];');
  }
  for(const [name,role] of Object.entries(inputs)) {
    assert.match(name,/^[a-z][A-Za-z]*$/);
    assert.ok(observed.has(role));
    const key=name.replace(/[A-Z]/g,c=>'_'+c).toUpperCase();
    constants.push('const INPUT_'+key+':Port=Port::'+role+';');
  }
  return constants.join('\n')+'\n'+[...programs].map(([key,plan])=>emit(key,plan)).join('\n');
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
