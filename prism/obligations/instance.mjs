import {identity} from '../../src/prism/intent.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';

// Trusted provider boundary. The expected executable address must be
// supplied independently. A program ID alone cannot attest the executable.
export function bind({manifest,key},bytes,expected){
  if(identity(manifest)!==key||kappa(bytes)!==expected)throw Error('Changed operand program');
  const {memory,PROGRAM,INPUT,OUTPUT,evaluate}=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  if(new TextDecoder().decode(new Uint8Array(memory.buffer,PROGRAM.value,key.length))!==key)
    throw Error('Incompatible operand program');
  const bits=Uint32Array.BYTES_PER_ELEMENT*8;
  const indices=new Map(manifest.facts.map((key,i)=>[key,i]));
  const outputs=manifest.outputs.map(o=>Object.freeze({...o}));
  const input=new Uint32Array(memory.buffer,INPUT.value,Math.ceil(indices.size/bits));
  const output=new Uint32Array(memory.buffer,OUTPUT.value,Math.ceil(outputs.length/bits));
  return established=>{
    input.fill(0);
    for(const fact of established){
      const i=indices.get(fact);
      if(i===undefined)throw Error('Unbound evidence');
      input[Math.floor(i/bits)]|=1<<(i%bits);
    }
    evaluate();
    return outputs.filter((_,i)=>output[Math.floor(i/bits)] & (1<<(i%bits)));
  };
}
