import test from 'node:test';
import assert from 'node:assert/strict';
import {image} from '../prism/obligations/radix-support.mjs';
import {lower,program} from '../tools/radix-support/lower.mjs';
import {layout} from '../tools/occupied/lower.mjs';
import {agreement} from '../tools/radix-support/verify.mjs';
import {read} from '../tools/headers/verify.mjs';
import {propose} from '../prism/obligations/proposal.mjs';
import {contract} from '../tools/radix-support/policy.mjs';
import {path} from '../tools/radix-support/admit.mjs';

const {enumerate}=image(layout);
const cells=Array.from({length:layout.cells},(_,i)=>i);
test('the image includes every reached coordinate in the original order, independent of writes and multiplicity',()=>{
  assert.deepEqual(enumerate([]),[]);
  for(const a of cells)for(const b of cells){
    const writes=[b,a,b];
    const order=enumerate(writes);
    assert.deepEqual(order.map(v=>v.index),cells.filter(i=>writes.includes(i)));
    for(const {index,bin,ordinal} of order)
      assert.equal(bin*layout.word+ordinal*layout.width,index*layout.width);
  }
  assert.deepEqual(enumerate(cells.toReversed()).map(v=>v.index),cells);
});
test('full signed product domain, cancellation and zero writes retain exact shifted sums',()=>{
  const {word,width,exponent,product,terms}=layout;
  const writes=[],values=cells.map(()=>0n);
  let exact=0n;
  for(let e=0;e<=exponent*2;e++){
    const index=Math.floor(e/width),low=e%width;
    const term=(e%2?1n:-1n)*BigInt(product);
    writes.push(index);
    values[index]+=term<<BigInt(low);
    exact+=term<<BigInt(e);
    const extreme=BigInt(terms)*BigInt(product)<<BigInt(low);
    assert.equal(BigInt.asIntN(word,extreme),extreme);
  }
  const ordered=enumerate(writes);
  assert.equal(ordered.length,cells.length);
  const sum=()=>ordered.reduce((s,{index,bin,ordinal})=>
    s+(values[index]<<BigInt(bin*word+ordinal*width)),0n);
  assert.equal(sum(),exact);
  values.fill(0n);
  assert.equal(sum(),0n);
  assert.deepEqual(enumerate([...writes,...writes]),ordered);
});
test('no index may alias a different image bit or escape a checked domain',()=>{
  for(const i of [-1,layout.cells,0.5,NaN])assert.throws(()=>enumerate([i]));
  for(const k of ['cells','ratio','width','word','exponent'])
    assert.throws(()=>image({...layout,[k]:0}));
  assert.throws(()=>image({...layout,cells:2*layout.cells,exponent:2*layout.exponent+layout.width/2}));
  assert.throws(()=>lower('different reducer'));
});
test('changing the ordered fold or bypassing a checked producer invalidates the trial',()=>{
  const request=read(path,'proposal');
  assert.equal(propose(request,contract).model.modelKappa,read(path,'admission').validation.prismModel.modelKappa);
  for(const [name,k] of [['image','producer'],['ordered','host'],['checked','cells']]){
    const other=structuredClone(request);
    other.expressions[name][1]=k;
    assert.throws(()=>propose(other,contract));
  }
  const record={...program().proof,result:read('prism/occupied','program').result};
  const linked=read('prism/occupied','linked');
  assert.throws(()=>agreement(record,linked,[]));
});
