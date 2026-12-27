// Probe the installed hash implementation in this isolated build process.
// Production never replaces a platform API.
import {createBLAKE3} from '../node_modules/hash-wasm/dist/index.esm.js';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const instantiate=WebAssembly.instantiate;
const memories=[];
try {
  WebAssembly.instantiate=async (...args)=>{
    const result=await instantiate(...args);
    const {memory,Hash_GetBuffer}=(result.instance??result).exports;
    assert.equal(typeof Hash_GetBuffer,'function');
    memories.push(memory);
    return result;
  };
  const verifier=await createBLAKE3();
  assert.equal(memories.length,1);
  const bytes=memories[0].buffer.byteLength;
  verifier.init().update(new Uint8Array(bytes)).digest();
  assert.equal(memories[0].buffer.byteLength,bytes);
  const source=kappa(readFileSync(new URL('../node_modules/hash-wasm/dist/index.esm.js',import.meta.url)));
  console.log(JSON.stringify({source,bytes},null,2));
} finally {
  WebAssembly.instantiate=instantiate;
}
