// Result coordinates determine access. Calls receive direct rights only.
// Nested observations contribute to total demand but retain their own grants.
import assert from 'node:assert/strict';
import {link,emit} from './operators.mjs';
import {passiveRows} from './walk.mjs';

function fields(record,keys){
  assert.ok(record&&typeof record==='object'&&!Array.isArray(record));
  assert.deepEqual(Object.keys(record).sort(),keys.split(' ').sort(),'incomplete scope contract');
}
function name(key){
  assert.ok(typeof key==='string'&&/^[a-zA-Z][a-zA-Z_0-9]*$/.test(key),'invalid scope identifier');
  return key;
}
function list(keys){
  assert.ok(Array.isArray(keys)&&keys.every(name));
  assert.equal(new Set(keys).size,keys.length,'duplicate scope binding');
  return keys;
}
function signature(types){
  assert.ok(Array.isArray(types));
  return types.map(name);
}
function receiver(reads){
  const ports=reads.map(p=>'Port::'+p).join(',');
  return 'Layer(($host).0,($host).1,const { &WorkingSet::new(&['+ports+']) })';
}

export function decoderABI(relations,domain){
  fields(domain,'entries operations delegates activation boundaryGroups traversal');
  const {entries,delegates,traversal}=domain;
  fields(traversal,'inputs observe advance');
  signature(traversal.inputs);
  name(traversal.observe);name(traversal.advance);
  const types=new Set(),operations=Object.create(null);
  const ports=new Set(list(relations.ports));
  const accounted=new Set();
  for(const [id,spec] of Object.entries(domain.operations)){
    fields(spec,'args results');
    const args=signature(spec.args);
    const returns=[],grants=[];
    assert.ok(Array.isArray(spec.results)&&spec.results.length);
    for(const result of spec.results){
      fields(result,'type reads invokes');
      returns.push(name(result.type));
      const reads=list(result.reads).flatMap(group=>{
        assert.ok(Object.hasOwn(relations.reads,group),'unknown read group');
        accounted.add(group);
        const roles=list(relations.reads[group]);
        assert.ok(roles.length&&roles.every(p=>ports.has(p)),'unbound read port');
        return roles;
      });
      const invokes=list(result.invokes);
      assert.ok(invokes.every(k=>Object.hasOwn(delegates,k)),'missing delegation');
      grants.push({reads:[...new Set(reads)],invokes});
    }
    for(const t of [...args,...returns])types.add(t);
    operations[name(id)]={args,returns,grants,passive:passiveRows(id)};
  }
  assert.deepEqual([...accounted].sort(),Object.keys(relations.reads).sort(),'unbound result edge');
  const observations=new Map();
  for(const [id,entry] of Object.entries(entries)){
    name(id);
    fields(entry,'inputs outputs');
    signature(entry.inputs);
    for(const [key,result] of Object.entries(entry.outputs)){
      assert.ok(!observations.has(name(key)),'ambiguous observation');
      observations.set(key,{inputs:entry.inputs,result:name(result)});
    }
  }
  for(const [alias,call] of Object.entries(delegates)){
    fields(call,'inputs observation result');
    assert.ok(/^[A-Z][A-Z_0-9]*$/.test(alias)&&!Object.hasOwn(relations.boundaries,alias));
    assert.deepEqual(observations.get(name(call.observation)),
      {inputs:signature(call.inputs),result:name(call.result)},'incompatible delegation');
  }
  for(const key of list(domain.activation)){
    assert.ok(Object.hasOwn(relations.boundaries,key),'unknown activation boundary');
  }
  for(const [key,group] of Object.entries(domain.boundaryGroups)){
    assert.ok(/^[a-z_]+$/.test(key)&&!Object.hasOwn(relations.groups,key));
    assert.ok(Object.hasOwn(relations.boundaries,group),'unknown boundary group');
  }
  return {operations,entries,types,copy:[],receiver,domain};
}

// Saturate an observation once all its dependencies are known. Deduplicate
// consumers and operands independently. No recursive calls or depth limit.
export function resolveScopes(programs,delegates,roots){
  const demand=new Map(),parents=new Map(),waiting=new Map();
  const used=new Set(),queue=[];
  for(const [key,plan] of programs){
    const needs=new Set(),local=new Set();
    for(const call of plan.accesses){
      for(const role of call.reads)local.add(role);
      for(const alias of call.invokes){
        assert.ok(Object.hasOwn(delegates,alias),'missing delegation');
        const child=delegates[alias].observation;
        assert.ok(programs.has(child),'undefined nested observation');
        used.add(alias);
        needs.add(child);
      }
    }
    for(const dep of needs){
      if(!parents.has(dep))parents.set(dep,[]);
      parents.get(dep).push(key);
    }
    demand.set(key,local);
    waiting.set(key,needs.size);
    if(!needs.size)queue.push(key);
  }
  assert.deepEqual([...used].sort(),Object.keys(delegates).sort(),'unused delegation');
  for(const key of roots)assert.ok(programs.has(key),'unbound root');
  for(const key of programs.keys())
    assert.ok(roots.has(key)||parents.has(key),'unreachable observation');
  for(const key of queue){
    const roles=demand.get(key);
    for(const owner of parents.get(key)??[]){
      const target=demand.get(owner);
      for(const role of roles)target.add(role);
      const count=waiting.get(owner)-1;
      waiting.set(owner,count);
      if(!count)queue.push(owner);
    }
  }
  assert.equal(queue.length,programs.size,'cyclic observation demand');
  for(const [key,plan] of programs)plan.footprint=Object.freeze([...demand.get(key)].sort());
}

export function validateTraversal(programs,sequence,traversal){
  fields(sequence.terminal,'advance observe');
  const roots=new Set([sequence.intermediate,...Object.values(sequence.terminal)]);
  for(const [mode,key] of Object.entries(sequence.terminal)){
    const plan=programs.get(key);
    assert.ok(plan,'missing observation');
    assert.deepEqual(plan.inputs,traversal.inputs,'incompatible traversal inputs');
    assert.equal(plan.root,traversal[mode],'incompatible traversal output');
  }
  // The target uses one emitting path for all nonempty outputs.
  assert.equal(sequence.intermediate,sequence.terminal.observe,'incompatible output path');
  return roots;
}
export function decoderPrograms(models,relations,domain,sequence){
  const abi=decoderABI(relations,domain);
  const programs=link(models,'decoder',Object.keys(abi.entries),{decoder:abi});
  const calls=[...programs.values()].flatMap(p=>p.calls);
  assert.deepEqual([...new Set(calls)].sort(),Object.keys(abi.operations).sort(),'unused operation');
  const roots=validateTraversal(programs,sequence,domain.traversal);
  resolveScopes(programs,domain.delegates,roots);
  return programs;
}
export function footprint(programs,entry){
  const roles=programs.get(entry)?.footprint;
  assert.ok(roles,'unresolved observation');
  return roles;
}
export function sharedRuns(programs,bindings,page,relations,domain,sequence) {
  const {boundaries}=relations, conditional=new Set(relations.conditional);
  assert.ok(Number.isSafeInteger(page) && page>0,'invalid page size');
  const roots=validateTraversal(programs,sequence,domain.traversal);
  const live=new Set(domain.activation.flatMap(key=>boundaries[key]));
  for(const root of roots)for(const role of footprint(programs,root))live.add(role);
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
export function emitDecoder(programs,ports,{boundaries,groups,inputs},domain) {
  const observed=new Set([...programs.values()].flatMap(p=>p.accesses.flatMap(a=>a.reads)));
  for(const port of Object.values(boundaries).flat()) observed.add(port);
  assert.deepEqual([...observed].sort(),[...ports].sort(),'working set differs from linked ports');
  const delegated=Object.fromEntries(Object.entries(domain.delegates).map(([alias,call])=>
    [alias,footprint(programs,call.observation)]));
  const projections=Object.fromEntries(Object.entries(domain.boundaryGroups).map(([key,group])=>
    [key,boundaries[group]]));
  const constants=Object.entries({...boundaries,...delegated}).map(([name,roles])=>
    'const '+name+': &WorkingSet = &WorkingSet::new(&['+roles.map(r=>'Port::'+r).join(',')+']);');
  for(const [key,roles] of Object.entries({...groups,...projections})) {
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

// Normalize by observation, operation occurrence and result ordinal. Local
// binders and declaration order do not participate in this address.
export function demandAddress(programs,domain,kappa){
  const rows=[...programs.keys()].sort().map(key=>{
    const {inputs,root,accesses,footprint}=programs.get(key);
    return [key,inputs,root,accesses.map(({op,indices,live,reads,invokes})=>
      [op,indices,live,reads,invokes.map(alias=>[alias,domain.delegates[alias].observation])]),footprint];
  });
  return kappa(Buffer.from(JSON.stringify([rows,[...domain.activation].sort()])));
}
