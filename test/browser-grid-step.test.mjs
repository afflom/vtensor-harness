import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contribution,lattice,reconstruction} from '../prism/obligations/grid-step.mjs';
import {evaluator} from '../prism/obligations/evaluate.mjs';
import {coordinates} from '../tools/interleave/lower.mjs';
import {lower as finite} from '../tools/scaled/lower.mjs';
import {lower} from '../tools/grid-step/lower.mjs';
import {bind} from '../tools/grid-step/intake.mjs';
import {verify} from '../tools/grid-step/check.mjs';

const {args}=finite().proof;
const {proof,rows}=lower();
const shape=coordinates();

test('the actual signed dictionary determines the translation and lane bounds',()=>{
  assert.deepEqual(proof.domains.map(d=>[d.origin,d.step,d.top,d.bounds.combined]),
    [[62,2,62,31744],[15,2,15,7680]]);
  const derive=(values,changes={})=>lattice(values,{...args,...changes},shape);
  const other=derive([3,9,15]);
  assert.equal(other.step,6);
  assert.equal(other.top,5);
  assert.deepEqual(other,derive([15,9,9,3]));
  assert.throws(()=>derive([31,32]),/unrepresentable intermediate/);
  assert.throws(()=>derive([3,9],{activation:[-129,127]}));
  assert.throws(()=>derive([3,9],{groups:2**30}));
  assert.throws(()=>derive([0]));
  assert.throws(()=>derive([1,-1]));
});

test('group-dependent factors survive summation across distinct signed activations',()=>{
  const plus=(a,b)=>a+b,mul=(a,b)=>a*b;
  const run=evaluator(contribution(proof.parts.length),{
    dot:mul,add:plus,widen:x=>x,plus,scale:mul,weight:mul
  });
  const finish=evaluator(reconstruction(),{mul,sub:(a,b)=>a-b});
  for(const {step,origin} of proof.domains){
    let raw=0,bias=0,expected=0;
    for(let i=0;i<proof.groups;i++){
      const factor=2*i+1;
      const inputs=[factor];
      for(let j=0;j<proof.parts.length;j++){
        const x=args.activation[(i+j)%2],w=j?-origin:origin;
        inputs.push(x,(w+origin)/step,x);
        expected+=x*w*factor;
      }
      const [p,s]=run(...inputs);
      raw+=p;
      bias+=s;
    }
    assert.deepEqual(finish(raw,bias,step,origin),[expected]);
  }
});
test('the activation and row contracts refuse an unrelated producer or consumer',()=>{
  assert.throws(()=>bind(''));
  assert.throws(()=>rows(''));
  assert.throws(()=>contribution(0));
});
test('generated WASM and intake reject stale dependencies and reproduce scalar products',async()=>{
  const {grid,code,magnitudeBytes,domains}=proof;
  const bytes=readFileSync('prism/products/grid.bin').subarray(0,magnitudeBytes);
  const values=[bytes.subarray(0,grid*code),bytes.subarray(grid*code)]
    .reduce((n,x)=>n+new Set(x).size,0);
  const [lo,hi]=args.activation;
  assert.equal(await verify(),2*values*(hi-lo+1)+domains.length*args.lanes*args.groups);
});
