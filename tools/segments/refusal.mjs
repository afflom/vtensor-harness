// Exercise the released transport boundary against the actual assembled
// checkpoint. Mutate only Blob slices, never the backing files.
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {deployed} from '../equations/verify.mjs';
import catalog from '../../prism/segments/catalog.json' with {type:'json'};
import {writeRecord} from '../qualify-flows.mjs';

async function exercise({weights,gguf,reader,createWeightReader,activation,deployment,plan,snapshot,planPages},segments){
  const result=[];
  async function reject(call,reason){
    try{await call();}catch(error){
      if(error.message===reason)return reason;
      throw error;
    }
    throw Error('Unverified operand accepted');
  }
  const binding=await reject(()=>planPages({...snapshot,segmentProof:null},gguf),'Missing verified row binding');
  const wasm=await (await fetch('./harness.wasm')).arrayBuffer();
  const fresh=()=>createWeightReader(wasm,activation.ring,deployment.budgets,plan,snapshot.root,activation);
  for(const {name,block,stride,bytes} of segments){
    const matches=[];
    for(const blob of weights){
      const header=await gguf.readHeader(blob);
      for(const t of header.tensors)if(t.name===name)matches.push({blob,start:header.dataStart+t.offset});
    }
    if(matches.length!==1)throw Error('Ambiguous row owner');
    const [{blob,start}]=matches;
    const offsets=[...new Set([start+bytes-stride,start,start+block-stride,start+block])];
    const same=async(frame,off)=>{
      const ref=new Uint8Array(await blob.slice(off,off+stride).arrayBuffer());
      if(frame.buffer.byteLength!==stride||!ref.every((v,i)=>new Uint8Array(frame.buffer)[i]===v))
        throw Error('Unexpected row bytes');
    };
    const single=await reader.send(blob,start,stride,name,'row');
    await same(single,start);
    const frames=await reader.send(blob,offsets,stride,name,'row');
    for(const [i,off] of offsets.entries())await same(frames[i],off);
    const {rowProofBytes,rowProofGroups,rowProofHits}=reader.stats();
    const invalid=await fresh();
    const at=start+stride;
    const byte=new Uint8Array(await blob.slice(at,at+1).arrayBuffer());
    byte[0]^=1;
    const corrupt=new Blob([blob.slice(0,at),byte,blob.slice(at+1)]);
    const rejected=await reject(()=>invalid.send(corrupt,[start],stride,name,'row'),'Indexed row identity mismatch');
    const closed=await reject(()=>invalid.send(blob,start,stride,name,'row'),'Weight reader closed after failed transfer');
    const untyped=await reject(async()=>(await fresh()).send(blob,start,stride,name),'Untyped indexed read');
    result.push({name,rows:offsets.length,rowProofBytes,rowProofHits,rowProofGroups,rejected,closed,untyped});
    reader=await fresh();
  }
  return {binding,result};
}
const url=new URL('../probe-browser.mjs?refusal',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  const s=Buffer.from(r.source).toString(), marker='// Record identities in a separate diagnostic run. Timed samples';
  assert.equal(s.split(marker).length,2);
  const segments=catalog.shards.flatMap(s=>s.segments);
  const source=s.replace(marker,()=> 'return ('+exercise+')({weights,gguf,reader,createWeightReader,activation,deployment,plan,snapshot,planPages},'+JSON.stringify(segments)+');');
  return {...r,source};
}});
const {probeBrowser}=await import(url).finally(()=>hook.deregister());
const [build,outputPath]=process.argv.slice(2);
const {output,unused}=await probeBrowser({build:resolve(build),artifact:deployed()});
assert.deepEqual(unused,[]);
writeRecord(outputPath,output);
console.log(output);
