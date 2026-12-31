// Affine cuts bind a physical resource over a live interval. Distinct
// intervals intersect their grants; co-live charges add within one cut.
// A terminal observation must remain reachable after every admitted step.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

export const unit='.local/system/grants.rs';
export const adapters=['src/chat.rs','src/context.rs','src/image.rs','src/transition.rs'];

// Resolve writes by their successor effects. A moved view retains its
// producer's allocation, including any suffix split from its logical row.
function lifetimes({records,effects},row){
  const result=[];
  for(const record of Object.values(records)){
    const actions=new Set(Object.values(record.bindings).flatMap(Object.values));
    for(const action of actions){
      const {realization,operands,operation,state}=effects[action];
      const {kind}=realization;
      if(kind==='rankUpdate'||kind==='predecessor')continue;
      assert.ok(['window','orderedPair','indexUpdate'].includes(kind));
      assert.equal(operands.length,1);
      const {mode,domain:[type,width]}=record.payload[operands[0]];
      const capacity=kind==='window'&&mode==='move'?['add',width,row]:width;
      result.push({operation,state,selector:record.selector,realization,type,capacity});
    }
  }
  return result;
}

function emitWrites(writes){
  const axes={groups:'GROUPS',d:'D',inner:'INNER',h:'H',streams:'STREAMS',kernel:'KERNEL',
    embeddingKernel:'EMBEDDING_KERNEL',ngram:'EMBEDDING_NGRAM',kvPair:'ROW',indexWidth:'ATTENTION_IDX'};
  const dimension=x=>{
    if(typeof x==='string'){assert.ok(Object.hasOwn(axes,x));return axes[x]}
    const [op,a,...args]=x;
    if(op==='past'){assert.equal(args.length,0);return dimension(a)+'.checked_sub(1)?'}
    assert.ok(args.length>0&&['add','mul','times'].includes(op));
    return args.reduce((s,v)=>s+'.checked_'+(op==='add'?'add':'mul')+'('+dimension(v)+')?',dimension(a));
  };
  const guards=new Map([['conditional','$condition'],[true,'$kind'],[false,'!$kind']]);
  return writes.map(({selector,realization:r,type,capacity})=>{
    assert.ok(guards.has(selector));
    let op;
    if(r.kind==='window'){
      assert.equal(type,'f32');
      op='window('+dimension(r.extent)+','+dimension(capacity)+')';
    }else if(r.kind==='orderedPair'){
      assert.equal(type,'f16');
      op='groups($group,'+dimension(capacity)+')';
    }else{
      assert.equal(type,'f32');assert.equal(r.kind,'indexUpdate');
      op='index($group,'+dimension(capacity)+')';
    }
    return '    if '+guards.get(selector)+'{$plan.'+op+'?;}';
  });
}
export function requirements({runtime,equivalence,evolution}){
  // The state carrier is a matrix per head. Its first dimension is the
  // flattened correction row of the admitted successor, not a model size.
  const stages=equivalence.substitutions.successors.domain.records;
  const effects=Object.entries(stages).filter(([,record])=>Object.values(record.bindings)
    .some(actions=>Object.hasOwn(actions,'delta')));
  const initial=effects.map(([name,record])=>{
    const {selector,payload}=record;
    const key=Object.keys(payload).find(k=>payload[k].parts.includes(evolution.retain.row));
    assert.ok(key&&evolution.ports.some(([role,kind])=>role==='prior'&&kind==='matrix'));
    assert.equal(evolution.initial,'positiveZero');
    assert.equal(evolution.ownership,'exclusiveRows');
    assert.equal(typeof selector,'boolean');
    return {name,selector,shape:[...payload[key].domain,'d'],origin:key,initial:evolution.initial};
  });
  assert.equal(initial.length,1);
  const writes=lifetimes(equivalence.substitutions.successors.domain,initial[0].shape[1]);
  const {terminal}=runtime.sequence;
  const {domain,resolution}=equivalence.substitutions.frontier;
  const {generate,complete}=domain.graphs;
  const pending=generate.nodes.outcome.recurrence.nodes.supply.yes.nodes.demand;
  assert.deepEqual(pending.value,['minimum',['length','pending'],['capacity']]);
  assert.deepEqual(complete.nodes.suffix.value,['difference',['length','ids'],'prior']);
  const event=output=>{
    const matches=Object.keys(terminal).filter(k=>terminal[k]===output);
    assert.equal(matches.length,1);
    return matches[0];
  };
  const repeat=event('state_only'),last=event('stage_output');
  const live=(mode)=>[{fixed:['transport'],rate:[mode]}];
  return {resolution,repeat,last,initial,writes,readout:domain.readout.grant,
    cuts:{[repeat]:live(repeat),[last]:live(last),predict:[{fixed:['transport','scores'],rate:[]}]},
    delivery:{borrow:'resolve',unresolved:complete.nodes.suffix.outputs[0],release:domain.lifecycle.custody.give}};
}

export function compile(program,kappa){
  const {domain,evidence,bindings,relation,...rest}=program.equivalence.substitutions.grants;
  assert.deepEqual(rest,{});
  assert.equal(relation,'ordered positive cover');
  assert.deepEqual(domain,requirements(program));
  assert.match(evidence,/^blake3:[0-9a-f]{64}$/);
  assert.deepEqual(Object.keys(bindings).sort(),adapters);
  const replaced=program.equivalence.substitutions.observation.bindings;
  const storage=program.equivalence.substitutions.persistence.bindings;
  for(const path of adapters)assert.equal(bindings[path][1],
    replaced[path]?.[0]??storage[path]?.[0]??kappa(readFileSync(path)),path);
  const {cuts,repeat,last}=domain;
  const abi={transport:'transport',scores:'scores'};
  for(const mode in program.runtime.sequence.terminal)abi[mode]=mode.toUpperCase()+'_WORKSPACE';
  const sum=terms=>terms.map(x=>{assert(Object.hasOwn(abi,x));return abi[x]}).reduce((a,b)=>a+'.checked_add('+b+').ok_or("capacity")?','0usize');
  const width=(mode,n)=>cuts[mode].reduce((bound,{fixed,rate})=>
    'cut('+bound+',available,'+sum(fixed)+','+sum(rate)+')',n);
  const {initial}=domain;
  const sites=initial.map(({selector,shape})=>{
    const [scalar,rows,columns]=shape;
    assert.equal(scalar,'f32');
    const axis=name=>{assert.match(name,/^[a-z][a-z0-9_]*$/);return name};
    return '        '+selector+'=>'+axis(rows)+'.checked_mul('+axis(columns)+').ok_or("capacity"),';
  });
  assert.equal(new Set(initial.map(e=>e.selector)).size,sites.length);
  const source=[
    '#[allow(unused_macros)]',
    'macro_rules! successor_charges {($plan:ident,$condition:ident,$kind:ident,$group:ident)=>{{',
    ...emitWrites(domain.writes),
    '}}}',
    'pub fn initial_extent(kind:bool,inner:usize,d:usize)->Result<usize,&\'static str>{',
    '    match kind{',...sites,'        _=>Ok(0),','    }','}',
    '#[derive(Clone,Copy,Debug)]',
    'pub struct Grant{advance:usize,observe:usize,pub held:usize}',
    'fn cut(n:usize,available:usize,fixed:usize,rate:usize)->usize{',
    '    let Some(room)=available.checked_sub(fixed) else{return 0};',
    '    match room.checked_div(rate){Some(k)=>n.min(k),None=>n}',
    '}',
    'impl Grant{',
    '    pub fn width(self,n:usize)->usize{',
    '        if n<=self.observe{n}else if self.observe==0{0}else{self.advance.min(n-1)}',
    '    }',
    '}',
    'pub fn cover(n:usize,limit:usize,available:usize,transport:usize,scores:usize)->Result<Grant,&\'static str>{',
    '    let demand=n.max(usize::from(limit>1));',
    '    if limit==0||'+width('predict','1')+'==0{return Err("capacity")}',
    '    let g=Grant{held:0,advance:'+width(repeat,'demand')+',observe:'+width(last,'demand')+'};',
    '    if demand>0&&g.width(demand)==0{return Err("capacity")}',
    '    Ok(g)',
    '}',''].join('\n');
  return {source,witness:{domain,evidence,bindings,unit:kappa(Buffer.from(source))}};
}

// The typed region emitter supplies the already checked ports. Lift the
// capacity primitive to a scoped, non-escaping grant. Failure releases
// the borrowed directory before any causal or publication effect.
export function specialize(name,signature,source,domain){
  const once=(s,from,to)=>{
    assert.equal(s.split(from).length,2,'ambiguous or absent grant port '+from);
    return s.replace(from,()=>to);
  };
  if(name==='advance'){
    source=once(source,'f.reserve=per_position.saturating_mul(self.history.len()-first);',
      'f.reserve=f.reserve.saturating_add(per_position.saturating_mul(self.history.len()-first));');
  }else if(name==='generate'){
    source=once(source,'let mut f=Frontier::new(db);','let mut f=Frontier::new(db);f.reserve=grant.held;');
    signature=once(signature,'db:&mut Store','grant:context::Grant,db:&mut Store');
    source=once(source,'context::batch()','grant.width(pending.len())');
  }else if(name==='complete'){
    const x=domain.delivery.unresolved;
    const end='let '+x+'=ids.len()-prior;';
    source=once(source,end,end+'\n        let grant=match context::prepare('+x+',count,live,prior,self.states.iter_mut().map(|s|&mut s.memory)){Ok(g)=>g,Err(reason)=>{db.paths=paths;return Err(reason)}};');
    source=once(source,'*self=Sequence::new();',
      'let mut fresh=Sequence::new();\n                for (former,next) in self.states.iter_mut().zip(&mut fresh.states){former.memory.clear();core::mem::swap(&mut former.memory,&mut next.memory);}\n                *self=fresh;');
    source=once(source,'self.generate(db,','self.generate(grant,db,');
  }else if(name==='infer'){
    signature=once(signature,'->Option<usize>',"->Result<Option<usize>,&'static str>");
    source=once(source,'self.generate(db,ids,limit,life,emit,None)',
      'let grant=context::prepare(ids.len(),limit,self.history.len(),self.history.len(),self.states.iter_mut().map(|s|&mut s.memory))?;\n        Ok(self.generate(grant,db,ids,limit,life,emit,None))');
  }
  return {signature,source};
}
