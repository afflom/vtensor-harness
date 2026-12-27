import artifact from '../../prism/verifier.json' with {type:'json'};
import { kappa } from '../../node_modules/prism-code/src/blake3.mjs';

const bytes=Uint8Array.from(atob(artifact.wasmBase64),c=>c.charCodeAt(0));
if(kappa(bytes)!==artifact.source) throw Error('Unbound SIMD verifier');
const compiled=WebAssembly.compile(bytes);
const hex=Array.from({length:1<<Uint8Array.BYTES_PER_ELEMENT*8},(_,i)=>i.toString(16).padStart(2,'0'));

// One stateless payload entry per owner. Incremental stream callers own
// their state. All instances share the compiled program, never mutable data.
export async function createVerifier() {
  const {exports:e}=await WebAssembly.instantiate(await compiled);
  e._initialize();
  const base=e.begin(), memory=e.memory.buffer;
  const width=Math.floor((memory.byteLength-base)/e.stripe())*e.stripe();
  if (artifact.bytes!==memory.byteLength || artifact.stripe!==e.stripe() ||
      width!==artifact.width || width<=0) throw Error('Verifier geometry mismatch');
  const input=new Uint8Array(memory,base,width);
  function update(data) {
    for (let i=0;i<data.byteLength;i+=width) {
      const chunk=data.subarray(i,i+width);
      input.set(chunk);
      e.update(chunk.byteLength);
    }
  }
  function finish() {
    const digest=new Uint8Array(memory,e.finish(),e.length());
    let result='blake3:';
    for(const byte of digest) result+=hex[byte];
    return result;
  }
  const probe=Uint8Array.from({length:e.stripe()+1},(_,i)=>i);
  update(probe);
  if(finish()!==kappa(probe)) throw Error('Prism payload address mismatch');
  e.begin();
  return {begin:e.begin,update,finish};
}
let owner;
export const payloadReady=createVerifier().then(verifier=>{owner=verifier;});
export function payloadKappa(data) {
  if (!owner) throw Error('Prism payload runtime is not ready');
  owner.begin();
  owner.update(data);
  return owner.finish();
}
