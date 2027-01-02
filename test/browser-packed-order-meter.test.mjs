import test from 'node:test';
import assert from 'node:assert/strict';
import {charge} from '../tools/packed-order/meter.mjs';

test('WASM meter counts memory operands before extension, splat and lane widening',()=>{
  for(const [op,amount] of Object.entries({'i32.load8_u':1,'i64.load16_s':2,'f32.load':4,'v128.load':16,
    'v128.load8x8_s':8,'v128.load16x4_u':8,'v128.load32x2_s':8,'v128.load16_splat':2,
    'v128.load64_zero':8,'v128.load8_lane':1}))assert.deepEqual(charge(op),{field:'load',amount});
  assert.deepEqual(charge('v128.store16_lane'),{field:'store',amount:2});
  assert.throws(()=>charge('call_indirect'));
  assert.throws(()=>charge('memory.init'));
});

test('Each observed dot covers the exact requested columns and every bulk copy charges both directions',async()=>{
  const {account}=await import('../tools/packed-order/account.mjs');
  const {read}=await import('../tools/headers/verify.mjs');
  const load=k=>read('prism/packed-order',k);
  const rows=load('rows'),linked=load('linked'),meter=load('meter');
  const {sums,visits}=account(rows,linked,meter);
  assert.equal(visits,rows.records.reduce((n,r)=>n+r.widths.length*rows.modules.length,0));
  for(const scopes of Object.values(sums))for(const [control,candidate] of Object.values(scopes)){
    assert(control.read>=control.copy&&control.write>=control.copy);
    assert.equal(control.dot,candidate.dot);
    assert.equal(candidate.copy,0);
  }
  const sample=meter.visits[0][1][0];
  sample.dot++;
  assert.throws(()=>account(rows,linked,meter));
  sample.dot--;
  sample.copy=1;
  assert.throws(()=>account(rows,linked,meter));
});
