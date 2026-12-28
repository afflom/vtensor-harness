// An explicit encoded-activation domain for the conformance executor.
// The GGML CPU traits decide the activation representation and reduction.
// It shares no result addresses or session grants with ordered binary32.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {rowProvider} from '../src/prism/transition.mjs';
import {canContract} from '../src/prism/decoders.mjs';

export function encodedProvider(path,lib,capacity){
  const native=createRequire(import.meta.url)(resolve(path));
  const libraries=Object.fromEntries(['ggml-cpu','ggml-base'].map(name=>{
    const file=realpathSync(join(lib,'lib'+name+'.so'));
    assert.equal(realpathSync(native[name]),file,'Unexpected CPU library');
    return [name,kappa(readFileSync(file))];
  }));
  const semantics={activation:'ggml vec_dot_type from_float or binary32 identity',
    reduction:'ggml CPU vec_dot per encoded row with nrc=1',libraries};
  const contraction=identity(semantics);
  const heap=1; // Zero is the provider's null address.
  const memory={buffer:new ArrayBuffer(0,{maxByteLength:heap+capacity})};
  const codecs=new Map();
  const counts={encodings:0,encodedBytes:0,rowProducts:0};
  const rows=rowProvider({memory,heap,addressable:capacity,contraction,
    grow:n=>memory.buffer.resize(memory.buffer.byteLength+n),
    layout(format,width){
      // The safetensors BF16 alias uses the same coefficient representation.
      const type=format===-1?30:format;
      assert.ok(canContract(type));
      const {input,stride,alignment,codec}=native.layout(type,width);
      if(codecs.has(type))assert.equal(codecs.get(type),codec);
      codecs.set(type,codec);
      const packed=start=>new Uint8Array(memory.buffer,start,input);
      return {codec,stride,input,alignment,weightAlignment:alignment,output:0,maxSpan:capacity,
        encode(start,x){
          native.encode(type,width,packed(start),x);
          counts.encodings++;
          counts.encodedBytes+=input;
        },
        contract(at,n,start,y,index){
          native.contract(type,width,packed(start),new Uint8Array(memory.buffer,at,n*stride),
            y.subarray(index,index+n));
          counts.rowProducts+=n;
        }};
    }
  },capacity);
  return {contraction,semantics,rows,counts,codecs};
}
