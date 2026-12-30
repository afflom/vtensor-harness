import assert from 'node:assert/strict';
import {integers,network} from '../system/integer.mjs';

export function checkIntegers(spec,{files,units},kappa) {
  const lower=(s,u=units)=>integers(s,u,kappa);
  const start=process.hrtime.bigint();
  const actual=lower(spec);
  const elapsed=process.hrtime.bigint()-start;
  assert.equal(actual,files.integer);
  const count=actual.match(/fn integer_/g).length;
  assert.equal(count,new Set(Object.values(spec.bindings)).size);
  console.log('Integer lowering replay',Object.keys(spec.bindings).length,'bases,',count,
    'programs,',Buffer.byteLength(actual),'source bytes,',String(elapsed),'ns');
  const renamed=JSON.parse(JSON.stringify(spec)
    .replaceAll('"group"','"a"').replaceAll('"lane"','"b"').replaceAll('"request"','"c"')
    .replaceAll('"weighted"','"differentName"'));
  assert.equal(lower(renamed),actual);
  // Reassociate in the exact domain, distribute the gain, exchange the
  // reductions and change factor order. No floating point law is involved.
  const exchanged=structuredClone(spec);
  exchanged.equations.weighted.value=['sum','lane',['sum','group',
    ['mul',['read','activation','request','group','lane'],
      ['mul',['read','weight','group','lane'],['read','gain','group']]]]];
  assert.equal(lower(exchanged),actual);
  for(const edit of [
    d=>d.domain='binary32',d=>d.ownership='exclusive',d=>d.overflow='wrap',
    d=>delete d.bindings.parityGrid,d=>d.bindings.pair='weighted',
    d=>d.bindings.extra='contraction',d=>delete d.equations.weighted,
    d=>d.equations.dead=d.equations.weighted,
    d=>d.equations.contraction.value[2][0]='fma',
    d=>d.equations.contraction.value.push(['read','unknown']),
    d=>d.equations.contraction.value[1]='request',
    d=>d.equations.weighted.value[2][1][2]='lane',
    d=>d.equations.weighted.value[2][2][2][1][3]='group',
    d=>d.equations.weighted.value[2][2][2][2][3]='unknown',
    d=>d.equations.weighted.value[2][2][2][1][1]='activation',
    d=>d.equations.weighted.value[2][2][2][2].pop(),
    d=>d.equations.weighted.value[2]=d.equations.weighted.value[2][2]
  ]) {
    const bad=structuredClone(spec);
    edit(bad);
    assert.throws(()=>lower(bad),String(edit));
  }
  const mutate=edit=>{
    const copy=structuredClone(units);
    for(const u of copy.values())if(u.integer?.gain)edit(u);
    return copy;
  };
  assert.throws(()=>lower(spec,mutate(u=>u.integer.gain=2**30)),/unrepresentable/);
  assert.throws(()=>lower(spec,mutate(u=>u.lanes++)),/invalid extent/);
  assert.throws(()=>lower(spec,mutate(u=>{if(u.basis==='signedGrid')u.integer.gain--})),/incompatible shared/);
  // Square domains conceal an index exchange from a shape-only checker.
  const square=mutate(u=>{u.lanes=u.integer.groups**2});
  const swapped=structuredClone(spec);
  swapped.equations.weighted.value[2][2][2][2]=['read','activation','request','lane','group'];
  assert.throws(()=>lower(swapped,square),/permuted/);
  const dot=bound=>network(spec.equations.contraction,new Map([
    ['weight',{shape:[1],bound}],['activation',{shape:[null,1],bound:1}]]));
  assert.equal(dot(2**31-1).maximum,2**31-1);
  assert.throws(()=>dot(2**31),/unrepresentable/);
  console.log('Verified integer domains, exact reassociation, coordinate identity and SIMD bounds');
}
