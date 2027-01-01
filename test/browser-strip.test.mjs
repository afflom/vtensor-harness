import {grant,extent} from '../tools/strip/grant.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {differences,quotes} from '../tools/strip/account.mjs';
import {lower} from '../tools/strip/lower.mjs';
import {lower as domain} from '../tools/scaled/lower.mjs';

const input=readFileSync('tools/packed-simd.rs','utf8');
test('immutable groups and dependent columns share one ordered coordinate domain',()=>{
  const {source,proof}=lower();
  const {proof:contract}=domain(input);
  assert.equal(proof.graph,contract.key);
  assert.equal(proof.output,identity(source));
  assert.equal(proof.input,identity(input));
  assert.deepEqual(proof.order,Array.from({length:contract.groups},(_,i)=>i));
  const indices=re=>[...source.matchAll(re)].map(m=>Number(m[1]));
  for(const re of [/block\.group\((\d+)\)/g,/self\.groups\.(\d+);/g,/&inputs\[(\d+)\];/g])
    assert.deepEqual(indices(re),proof.order);
  const [prepare,consume]=source.split('pub fn term');
  assert(!prepare.includes('&inputs['));
  assert(!consume.includes('block.group'));
  assert.equal(consume.slice(consume.indexOf('let value =')),input.slice(input.indexOf('let value =')));
  const step=input.slice(input.indexOf('let (l, h)'),input.indexOf('\n        }\n        let value'));
  assert(step.includes('i32x4_dot_i16x8'));
  assert.equal(consume.split(step).length-1,contract.groups);
});

test('changed binding, order, floating point law or second lowering needs fresh admission',()=>{
  assert.throws(()=>lower(lower().source));
  for(const [a,b] of [['block.group(g)','block.group(0)'],['at(0)','at(1)'],
    ['self.scale * scale','self.scale + scale'],['i32x4_add','i32x4_sub']]){
    assert(input.includes(a));
    assert.throws(()=>lower(input.replace(a,b)));
  }
});

test('adjacent prices follow the changed identity and retain every observation',()=>{
  const input=[['old',5],['new',7],['new',3],['old',8]];
  const measure=xs=>differences(xs,r=>r[0],'old','new',{ms:r=>r[1]});
  const {pairs,omitOne}=measure(input);
  assert.deepEqual(pairs.map(({first,deltas})=>[first,deltas.ms]),[[false,2],[true,-5]]);
  assert.deepEqual(omitOne.ms,[-5,2]);
  assert.throws(()=>measure(input.slice(1)));
  assert.throws(()=>measure(input.toSorted()));
});

test('the later traversal cannot inform an earlier choice or erase calibration work',()=>{
  const input={providers:[{module:'image'}],observations:[{digest:'same'}]};
  const trial=structuredClone(input);
  trial.observations[0].times=[[[1,8],[2,3]]];
  const [r]=quotes(input,trial,['a','b']);
  assert.deepEqual(r.selected,{a:1,b:0});
  assert.equal(r.firstPassMs,3);
  assert.equal(r.heldOutMs,8);
  assert.equal(r.minimumMs,3);
  assert.equal(r.repeatedWinners,0);
  trial.observations[0].digest='changed';
  assert.throws(()=>quotes(input,trial,['a','b']));
});

test('isolated lookup callers must agree on the unowned provider span',()=>{
  const memory=new WebAssembly.Memory({initial:1});
  const base=memory.buffer.byteLength;
  const entry=(codec,address)=>'prism_lookup_'+codec+' i32.const '+(address+Uint32Array.BYTES_PER_ELEMENT)
    +' i32.load i32.const '+address+' i32.load local.tee 0 i32.sub i32.const '+Math.log2(BigUint64Array.BYTES_PER_ELEMENT)+' i32.shr_s end';
  const symbols=['prism_compact_a','prism_compact_b',entry('a',0)];
  assert.throws(()=>grant(memory,symbols));
  assert.throws(()=>grant(memory,[...symbols,entry('b',Uint32Array.BYTES_PER_ELEMENT)]));
  const valid=[...symbols,entry('b',0)];
  assert.equal(grant(memory,valid),extent);
  assert.deepEqual([...new Uint32Array(memory.buffer,0,2)],[base,base+extent]);
  const claimed=memory.buffer.byteLength;
  assert.throws(()=>grant(memory,valid));
  assert.equal(memory.buffer.byteLength,claimed);
});
