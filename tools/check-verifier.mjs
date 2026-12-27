// Bind the isolated SIMD verifier to its measured storage and ABI.
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const wasm=process.argv[2]?readFileSync(process.argv[2]):
  Buffer.from(JSON.parse(readFileSync('prism/verifier.json')).wasmBase64,'base64');
const module=await WebAssembly.compile(wasm);
assert.deepEqual(WebAssembly.Module.imports(module),[]);
const {exports:e}=await WebAssembly.instantiate(module);
e._initialize();
const bytes=e.memory.buffer.byteLength;
const stripe=e.stripe();
const width=Math.floor((bytes-e.begin())/stripe)*stripe;
assert.ok(width>0);
const input=new Uint8Array(e.memory.buffer,e.begin(),width);
for(const n of [0,1,stripe-1,stripe,stripe+1,width-1,width,width+1,width+stripe]) {
  const data=Uint8Array.from({length:n},(_,i)=>i%251);
  e.begin();
  for(let i=0;i<n;i+=width) {
    const chunk=data.subarray(i,i+width);
    input.set(chunk);
    e.update(chunk.length);
  }
  assert.equal('blake3:'+Buffer.from(e.memory.buffer,e.finish(),e.length()).toString('hex'),kappa(data));
  assert.equal(e.memory.buffer.byteLength,bytes);
}
console.log(JSON.stringify({source:kappa(wasm),bytes,stripe,width,wasmBase64:wasm.toString('base64')},null,2));
