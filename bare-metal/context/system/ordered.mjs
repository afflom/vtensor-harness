// A rank edge and a physical producer are distinct dependencies. The
// producer address is monotone in issue order. Joining it with the previous
// release gives the first instant at which an update may consume its input.
import assert from 'node:assert/strict';
import {maps} from './numerics.mjs';

export function ordered(spec,program,arithmetic) {
  assert.deepEqual(Object.keys(spec).sort(),[
    'address','available','axis','delivery','ownership','partition','seed','settlement','trailing','transition'
  ]);
  const {partition,axis,address,available,seed,transition,trailing}=spec;
  assert.ok(Array.isArray(partition)&&partition.length===1);
  assert.deepEqual(address,[...partition,axis]);
  assert.ok(address.every(a=>typeof a==='string'&&a.length)&&new Set(address).size===address.length,
    'invalid ordered coordinates');
  assert.equal(spec.delivery,'ascending');
  assert.equal(spec.ownership,'moveFirst');
  assert.equal(spec.settlement,'afterLast');
  assert.ok(Array.isArray(available)&&available.length===3&&available[0]==='max');
  const deps=available.slice(1).sort();
  assert.deepEqual(deps,['predecessor','producer'],'incomplete readiness join');
  // The order of a join does not affect its identity. The same is not true
  // of the numerical reduction. Bind it to the verified scalar signatures.
  const release='#[inline] fn release('+deps.map(x=>x+':usize').join(',')+
    ')->usize{'+deps[0]+'.'+available[0]+'('+deps[1]+')}\n';
  assert.equal(seed,'zero');
  assert.ok(Object.hasOwn(program,transition));
  const [types,update]=program[transition];
  assert.deepEqual(types,['row','scalar']);
  assert.deepEqual(update,['accumulate',0,1,2]);
  assert.deepEqual(arithmetic.functions[update[0]],{ports:['total','value','factor'],
    result:['add32','total',['mul32','value','factor']]});
  assert.deepEqual(trailing,['gain',2]);
  assert.deepEqual(arithmetic.functions[trailing[0]],{ports:['logit'],result:['sigmoid','logit']});

  // Substitute the ordered fold's zero into the first transition. Binding
  // operand one as the destination transfers ownership without removing
  // the first addition (observable for negative zero). The last scalar can
  // be evaluated once per partition, independently of its lane domain.
  function apply(term,bindings) {
    if(Array.isArray(term))return [term[0],...term.slice(1).map(t=>apply(t,bindings))];
    assert.ok(Number.isSafeInteger(term)&&Object.hasOwn(bindings,term));
    return bindings[term];
  }
  const generated={...program};
  delete generated[transition];
  function derive(name,kinds,body) {
    assert.ok(!Object.hasOwn(generated,name),'ambiguous fold realization');
    generated[name]=[kinds,body];
  }
  const final=apply(update,[0,1,trailing]);
  const first=[seed,0,1];
  derive('update_ordered',types,update);
  derive('begin_ordered',types.slice(1),apply(update,first));
  derive('finish_ordered',types,final);
  derive('only_ordered',types.slice(1),apply(final,first));
  return {release,maps:maps(generated,arithmetic)};
}
