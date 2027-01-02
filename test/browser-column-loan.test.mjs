import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {traffic} from '../prism/obligations/column-loan.mjs';
import {lower} from '../tools/column-loan/lower.mjs';
import {read} from '../tools/headers/verify.mjs';
import {path} from '../tools/column-loan/admit.mjs';
const {agreement,realize}=await import('../tools/column-loan/verify.mjs');
const {inspect}=await import('../tools/column-loan/inspect.mjs');

test('One producer lends exactly the shared coefficient span to the original ordered fold',()=>{
  const {simd,program,relation}=lower();
  assert.deepEqual(relation,read(path,'program'));
  assert.match(simd,/groups: &groups/);
  assert.match(program,/Compact::scoped\(weight,/);
  assert.throws(()=>lower(program));
  const {witness,owner}=realize(path);
  assert.deepEqual(owner,read(path,'owner'));
  assert(witness.outputs>0);
  const wat=readFileSync(path+'/compact.wat','utf8');
  assert.throws(()=>inspect(wat.replace('i32x4.dot_i16x8_s','memory.copy'),
    witness.instructions,owner.base,owner.wasm));
});

test('Unsigned byte volumes count both sides of publication and retain read demand',()=>{
  const {price}=traffic();
  const input={blocks:3,uses:10,extent:7,transfer:7};
  assert.deepEqual(price(input),{write:21,read:70,publish:21,total:133});
  assert.deepEqual(price({...input,transfer:0}),{write:21,read:70,publish:0,total:91});
  assert.throws(()=>price({...input,uses:1}));
  assert.throws(()=>price({...input,transfer:-1}));
  assert.throws(()=>price({...input,extent:Number.MAX_SAFE_INTEGER}));
});

test('An altered shared boundary, incomplete coverage or invalid price cannot qualify',()=>{
  const [r,s,m]=['rows','scales','shared'].map(k=>read(path,k));
  agreement(r,s,m);
  const bad=structuredClone(m);
  bad.observations[0].digest='0'.repeat(bad.observations[0].digest.length);
  assert.throws(()=>agreement(r,s,bad));
  assert.throws(()=>agreement({...r,observations:r.observations.slice(1)},s,m));
  r.observations[0].times[0][0]=NaN;
  assert.throws(()=>agreement(r,s,m));
});

test('The arithmetic expression cannot substitute a column for its immutable producer or skip the loan',async()=>{
  const {contract}=await import('../tools/column-loan/policy.mjs');
  const {propose}=await import('../prism/obligations/proposal.mjs');
  const request=read(path,'proposal');
  assert.equal(propose(request,contract).model.modelKappa,read(path,'admission').validation.modelKappa);
  for(const [id,expr] of [['ordered',['consume','coefficients','columns']],
    ['coefficients',['factor','uses','columns']],['loan',['borrow','columns','lifetime']]]){
    const changed=structuredClone(request);
    changed.expressions[id]=expr;
    assert.throws(()=>propose(changed,contract));
  }
});
