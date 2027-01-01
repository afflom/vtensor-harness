import test from 'node:test';
import assert from 'node:assert/strict';
import {affineDot,reduction} from '../prism/obligations/affine-dot.mjs';
import {evaluator} from '../prism/obligations/evaluate.mjs';
import {coordinates} from '../tools/interleave/lower.mjs';
import {lower as finite} from '../tools/scaled/lower.mjs';
import {lower} from '../tools/affine-dot/lower.mjs';
import {verify} from '../tools/affine-dot/check.mjs';
const {args}=finite().proof;
const coord=coordinates();

test('the aggregate bound rules out unsafe lanes even when individual dots fit',()=>{
  const plan=affineDot(args,coord);
  const {proof}=lower();
  assert.equal(proof.key,plan.program.key);
  const {activation:[lo],lanes,groups,factor,magnitude}=args;
  assert.equal(proof.offset,magnitude);
  assert.equal(proof.bounds.total,-lo*magnitude*lanes*groups*factor);
  const compile=changes=>affineDot({...args,...changes},coord);
  assert.throws(()=>compile({magnitude:64}),/sign bit/);
  assert.throws(()=>compile({lanes:lanes*2}),/accumulator/);
  assert.throws(()=>compile({groups:groups*lanes*2}),/accumulator/);
  assert.throws(()=>compile({activation:[lo-1,0]}));
  assert.throws(()=>compile({factor:Infinity}));
  assert.throws(()=>compile({lanes:lanes+1}));
});
test('changing the origin preserves every integer contribution across the admitted basis',()=>{
  const {program,offset,parts}=affineDot(args,coord);
  const run=evaluator(program,{dot:(x,w)=>x*w,subtract:(a,b)=>a-b,add:(a,b)=>a+b});
  const [lo,hi]=args.activation;
  for(let w=-args.magnitude;w<=args.magnitude;w++)for(let x=lo;x<=hi;x++){
    const inputs=parts.flatMap((_,i)=>i?[lo,offset]:[x,w+offset]);
    const [p]=run(offset,...inputs);
    assert.equal(p+0,x*w+0);
  }
});
test('linked WASM matches independent signed arithmetic on extremes and independent positions',async()=>{
  const [lo,hi]=args.activation;
  const witnesses=2*(hi-lo+1)*(args.magnitude*2+1)+args.lanes;
  assert.equal(await verify(),coord.words*witnesses);
});

test('reassociation preserves the corrected signed representative before widening',()=>{
  const {parts,offset}=affineDot(args,coord);
  const combined=['raw0','raw1','add','bias0','bias1','add','subtract'];
  const local=['raw0','bias0','subtract','raw1','bias1','subtract','add'];
  for(const order of [combined,local]){
    assert.match(reduction(parts,order),/^blake3:/);
    assert.throws(()=>reduction(parts,order.map(op=>op==='subtract'?'add':op)));
    assert.throws(()=>reduction(parts,order.map(op=>op==='bias0'?'bias1':op)));
    assert.throws(()=>reduction(parts,order.concat('widen')));
  }
  // The intermediate shifted sum wraps. The recovered signed sum fits.
  const x=args.activation[0],w=args.magnitude;
  const pair=coord.bytes/coord.words;
  const shifted=x*(w+offset)*pair*parts.length;
  const signed=n=>Int16Array.of(n)[0];
  assert.notEqual(signed(shifted),shifted);
  assert.equal(signed(signed(shifted)-x*offset*pair*parts.length),x*w*pair*parts.length);
});
