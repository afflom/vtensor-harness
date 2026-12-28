import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileRows,lowerRow} from '../tools/row-algebra.mjs';
import {laws} from '../tools/derive-rows.mjs';
import {rows} from '../src/prism/rows.mjs';

const f=Math.fround;
test('numerical definitions generate the checked-in executable and share by incidence',()=>{
  assert.equal(compileRows(laws),readFileSync('src/prism/rows.mjs','utf8'));
  assert.equal(rows.readout,rows.attention);
  assert.equal(lowerRow(laws.attention).definition,lowerRow(structuredClone(laws.readout)).definition);
  assert.notEqual(lowerRow(laws.rms).definition,lowerRow(laws.l2).definition);
  const [x,y]=[['vector',0],['vector',1]];
  assert.notEqual(lowerRow(['round',['sub',x,y]]).definition,lowerRow(['round',['sub',y,x]]).definition);
  assert.notEqual(lowerRow(['round',['mul',x,y]]).definition,
    lowerRow(['round',['mul',x,x]]).definition);
  for(const term of [['vector',1],['scalar',-1],['sum32',['width']],['sum32',['mul',x,y]],
    ['max32',x,y],['round',['unknown',x]],['constant',Infinity],['div',x,y]])
    assert.throws(()=>lowerRow(term),/Invalid row equation/);
});
test('common activation contributions survive a reduction in the output row',()=>{
  const norm=lowerRow(laws.probabilities),delta=lowerRow(laws.delta);
  assert.equal(norm.passes,3);
  assert.equal(norm.shared,1);
  assert.equal(norm.source.match(/Math.exp/g).length,1);
  assert.equal(delta.passes,2);
  assert.equal(delta.shared,1);
});
test('generated kernels preserve ordered reductions, offsets and immutable predecessor state',()=>{
  const input=Float32Array.of(23,1e4,-1e4,-0,0,3.5,-2,0.25,5);
  const key=Float32Array.of(1,1,-1,2,-3,4,1,3);
  const prior=input.slice(),dst=new Float32Array(input.length),eps=1e-7;
  for(let n=1;n<=key.length;n++){
    dst.fill(9);
    const x=input.slice(1,n+1);
    const dot=(a,b)=>a.reduce((total,v,i)=>f(total+f(v*b[i])),0);
    const product=dot(x,key);
    assert.equal(rows.dot(n,input,1,key,0),product);
    assert.equal(rows.readout(n,input,1,key,0,0.125),f(product*0.125));
    const square=dot(x,x);
    for(const [run,s] of [[rows.rms,f(square/n)],[rows.l2,square]]){
      const scale=f(1/Math.sqrt(f(s+eps)));
      run(n,input,1,eps,dst,1);
      assert.deepEqual(dst.slice(1,n+1),x.map(v=>v*scale));
    }
    rows.weightedRms(n,input,1,key,0,eps,1,dst,1);
    const scale=f(1/Math.sqrt(f(f(square/n)+eps)));
    assert.deepEqual(dst.slice(1,n+1),x.map((v,i)=>f(v*scale)*f(key[i]+1)));
    const high=Math.max(...x),ex=x.map(v=>Math.exp(f(v-high)));
    const total=ex.reduce((s,v)=>f(s+v),0);
    rows.probabilities(n,input,1,dst,1);
    assert.deepEqual(dst.slice(1,n+1),ex.map(v=>v/total));
    const decayed=x.map(v=>v*0.75),error=f(3-dot(decayed,key)),correction=f(0.25*error);
    rows.delta(n,input,1,key,0,0.75,3,0.25,dst,1);
    assert.deepEqual(dst.slice(1,n+1),decayed.map((v,i)=>v+f(key[i]*correction)));
    assert.equal(dst[0],9);
    assert.ok(dst.slice(n+1).every(x=>x===9));
    assert.deepEqual(input,prior);
  }
});
