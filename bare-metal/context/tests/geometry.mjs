// Differential against independently rounded allocations, with different
// dense and indexed shapes and no dependence on the reference checkpoint.
import assert from 'node:assert/strict';
import {profiles,reservation} from '../system/geometry.mjs';

export function checkGeometry(desired,platform) {
  const form=desired.reservation;
  const compile=(expr,board=platform)=>reservation(expr,board,desired.execution.continuation.wordBits);
  const quote=compile(form);
  const programs=new Map([['out',{footprint:['a','b']}],
    ['state',{footprint:['a']}]]);
  const path={advance:{intermediate:'out',terminal:'state'},observe:{intermediate:'out',terminal:'out'}};
  const small={a:[3,1,1,0],b:[5,7,6,8]};
  const large={a:[4,2,1,0],b:[17,12,4,16]};
  const shape={phase:5,hidden:3,streams:2,selected:3,stages:[small,small,large]};
  let calls=0;
  const prices=profiles((...args)=>{calls++;return quote(...args)},programs,path,shape);
  const unit=platform.extents.record.length*desired.execution.continuation.wordBits/8;
  const bytes=x=>{let size=unit;while(size<Float32Array.BYTES_PER_ELEMENT*x)size+=unit;return size};
  const cost=([a,b])=>bytes(a)+bytes(b);
  const single=bytes(shape.phase)+bytes(shape.hidden*shape.streams)+cost(small.a);
  const stage=({a,b})=>bytes(shape.phase)+bytes(shape.hidden*shape.streams)+cost(a)+shape.selected*cost(b);
  const prior=stage(small);
  assert.deepEqual(prices,{peaks:{advance:Math.max(prior,bytes(shape.phase)+bytes(shape.hidden*shape.streams)+cost(large.a)),
    observe:Math.max(prior,stage(large))},distinctLayouts:3,stages:3});
  assert.equal(calls,prices.distinctLayouts);
  const dense={...shape,stages:[{a:small.a}]};
  assert.deepEqual(profiles(quote,programs,path,dense).peaks,{advance:single,observe:single});
  const empty=profiles(quote,programs,path,{...dense,phase:0}).peaks;
  assert.deepEqual(empty,{advance:single-bytes(shape.phase),observe:single-bytes(shape.phase)});
  for(const phase of [-1,0.5,Number.MAX_SAFE_INTEGER,undefined])
    assert.throws(()=>profiles(quote,programs,path,{...shape,phase}));
  assert.throws(()=>compile(['peak','stages',form[2][2]]),/incomplete geometry/);
  for(const n of [1,2,3,7,8,9,255,256,257]) {
    assert.equal(quote([{operands:[{input:n,output:n+1,copies:n}]}],n,2,0),
      bytes(n*2)+n*(bytes(n)+bytes(n+1)));
  }
  assert.throws(()=>profiles(quote,programs,path,{...shape,selected:5}),/multiplicity/);
  assert.throws(()=>profiles(quote,programs,path,{...shape,stages:[]}),/empty schedule/);
  assert.throws(()=>profiles(quote,programs,path,{...shape,hidden:Number.MAX_SAFE_INTEGER}),/overflowing/);
  assert.throws(()=>profiles(quote,programs,{advance:{...path.advance,intermediate:'missing'}},shape),/undefined observation/);
  assert.throws(()=>compile(form,{...platform,allocation:'other'}));
  for(const bad of [
    ['sum','operands','input'], ['peak','stages','copies'],
    ['peak','stages',['add','hidden','streams']],
    ['peak','stages',['bytes','f64','hidden']],
    ['peak','stages',['sum','operands','unknown']],
    ['peak','stages',['bytes','f32','hidden']]
  ])assert.throws(()=>compile(bad));
  console.log('Verified shape reuse, causal peaks, allocator units, checked widths and selection domains');
}
