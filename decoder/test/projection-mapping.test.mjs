import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {projectionMapping} from '../src/prism/projection-mapping.mjs';
import {contractRows} from '../src/prism/transition.mjs';

function fixture(){
  const heap=32,unit=16,addressable=128;
  const memory={buffer:{byteLength:heap}},calls=[];
  let free=addressable,last=heap;
  const mapping=projectionMapping({heap,unit,addressable,memory,coordinate:w=>w.address,
    grow(bytes){
      calls.push(bytes);
      memory.buffer.byteLength+=Math.ceil(bytes/unit)*unit;
    },
    frontier:()=>last,available:()=>free});
  return {mapping,calls,memory,grant:n=>{free=n;},tail:n=>{last=n;}};
}

test('only a proved minimum of distinct operand demand can extend the mapping',()=>{
  const {mapping,calls,memory}=fixture();
  const operand={address:'A',bytes:96,shape:[2,2,6],read(){throw Error('premature read');}};
  const demand=mapping.compile([{operand,ordinals:2},{operand:{...operand},ordinals:3},
    {operand:{address:'B',bytes:16,shape:[2,2]},ordinals:1}]);
  assert.equal(mapping.stats().resident,0);
  demand();
  assert.deepEqual(calls,[64]);
  assert.equal(memory.buffer.byteLength,96);
  assert.equal(mapping.stats().resident,0);
  mapping.adjust('A',16,48);
  mapping.adjust('B',16,64);
  demand();
  assert.deepEqual(calls,[64]);
  mapping.adjust('A',32,96);
  demand();
  assert.equal(mapping.stats().resident,64);
  assert.deepEqual(calls,[64]);
  assert.throws(()=>mapping.compile([{operand,ordinals:7}]),/projection domain/);
  assert.throws(()=>mapping.compile([{operand:{...operand,bytes:95},ordinals:1}]),/projection domain/);
});

test('fragmented lifetimes invalidate the last address independently of byte coverage',()=>{
  const {mapping,calls,tail,grant}=fixture();
  mapping.extend(96);
  mapping.adjust('A',16,48);
  mapping.adjust('B',16,96);
  mapping.cover(16);
  assert.deepEqual(calls,[64,16]);
  mapping.adjust('B',-16,96);
  tail(48);
  mapping.cover(64);
  assert.deepEqual(calls,[64,16]);
  grant(65);
  mapping.cover(96);
  assert.deepEqual(calls,[64,16]);
  grant(112);
  mapping.cover(96);
  assert.deepEqual(calls,[64,16,32]);
  assert.deepEqual(mapping.stats(),{resident:16,expanded:112,planned:2,extensions:3});
  assert.throws(()=>mapping.adjust('A',-17,48),/coverage/);
  assert.throws(()=>mapping.cover(-1),/demand/);
});

test('an interrupted reader cannot publish a resident row or retire a sibling lease',()=>{
  const wasm=new WebAssembly.Instance(new WebAssembly.Module(readFileSync('dist/decoder.wasm'))).exports;
  const rows=contractRows(wasm,wasm.memory.buffer.byteLength);
  const data=Float32Array.of(1,2,3,4);
  let failed=true;
  const matrix={address:identity([...data]),bytes:data.byteLength,shape:[2,1,2],format:0,
    read(offset,n){
      if(offset&&failed)throw Error('interrupted reader');
      return new Uint8Array(data.buffer,offset,n);
    }};
  const x=Float32Array.of(1,1);
  assert.throws(()=>rows(matrix,x,[0,1]),/interrupted reader/);
  assert.equal(rows.stats().mapping.resident,data.byteLength/2);
  failed=false;
  assert.deepEqual([...rows(matrix,x,[1,0])],[7,3]);
  assert.equal(rows.stats().reads,2);
  assert.equal(rows.stats().mapping.resident,data.byteLength);
  rows.resize(0);
  assert.equal(rows.stats().mapping.resident,0);
  rows.close();
});
