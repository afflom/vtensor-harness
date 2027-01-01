// Observe destination coordinates after Wllama has split the GGUF.
// The offsets on these file-backed views differ from the original shards.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const url=new URL('../placement/trace.mjs',import.meta.url);
const hook=registerHooks({load(path,context,next){
  const result=next(path,context);
  if(path!==url.href)return result;
  const src=Buffer.from(result.source).toString();
  const key='return {layout,activation,stats:reader.stats()};';
  assert.equal(src.split(key).length,2);
  return {...result,source:src.replace(key,()=>`
          const headers=[];
          for(const [blob] of spans){
            const {dataStart,tensors}=await gguf.readHeader(blob);
            const sorted=tensors.slice().sort((a,b)=>a.offset-b.offset);
            headers.push({dataStart,size:blob.size,items:sorted.map(t=>[t.name,t.offset])});
          }
          return {layout,activation,stats:reader.stats(),headers};`)};
}});
try{await import(url);}finally{hook.deregister();}
