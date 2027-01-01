import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lower,contraction} from '../tools/scaled/lower.mjs';
import {moduleBytes} from '../tools/scaled/check.mjs';

test('the finite cut lifts exactly the operands independent of the activation column',()=>{
  const {proof}=lower();
  assert.deepEqual(proof.dependencies,{0:[0,1],1:[2]});
  assert.deepEqual(proof.coefficient.map(x=>x.axes),[[1,2],[1]]);
  assert.deepEqual(proof.application.index,{slot:2,axes:[1,2]});
  const {lanes,groups,magnitude,factor,activation}=proof.args;
  const maximum=magnitude*factor;
  const bound=maximum*lanes*groups*Math.max(...activation.map(Math.abs));
  assert.deepEqual(proof.bounds.stages[1],[-maximum,maximum].map(String));
  assert.deepEqual(proof.bounds.stages.at(-1),[-bound,bound].map(String));
  assert.notEqual(proof.input,proof.output);
});

test('unknown domains, transposed columns and overflows cannot share the scoped product',()=>{
  const {args}=lower().proof;
  for(const changed of [{columns:['group','lane']},{columns:['column','lane','group']},
    {columns:['column','group']},{factor:Math.ceil(2**15/args.magnitude)},
    {groups:2**31},{activation:[-Infinity,Infinity]}]){
    assert.throws(()=>contraction({...args,...changed}));
  }
  const input=readFileSync('tools/packed-simd.rs','utf8');
  assert.throws(()=>lower(input.replace('load(l)','load(h)')));
  const grid=readFileSync('prism/products/grid.bin');
  grid[0]^=1;
  assert.throws(()=>lower(input,grid));
});

test('both signed grids preserve every tested ordered partial and rejected input in WASM',async()=>{
  const {instance}=await WebAssembly.instantiate(await moduleBytes());
  const {args:{activation,lanes,groups}}=lower().proof;
  assert.equal(instance.exports.verify(),(activation[1]-activation[0]+1)*(lanes*groups+2));
});
