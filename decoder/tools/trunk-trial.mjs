// Independent applications of the same checkpoint. Only reference outputs
// are compared. No reference activations or ordinals drive the guest.
import {readFileSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {openShards} from './trunk-reader.mjs';
import {importTrunk} from './import-trunk.mjs';
import {fixture} from './trunk-fixture.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {contractRows} from '../src/prism/transition.mjs';
import {identity} from '../src/prism/intent.mjs';
import profile from '../prism/trunk.json' with {type:'json'};
import coding from '../prism/verification.json' with {type:'json'};

export async function compareTrunk(build,folder,oracle,mode,realize){
  const dir=resolve(folder),files=await openShards();
  try{
    const {spec,report}=await importTrunk(build);
    assert.deepEqual(report,profile);
    files.check();
    const {kernel,compression,embedding}=spec.parameters;
    // Include a complete conditioning n-gram and advance past the first
    // completed pool and recurrent convolution history.
    const tokens=coding.coding.prompt.slice(0,embedding.ngram);
    const positions=Math.max(...compression,kernel,tokens.length)+1;
    fixture(dir,spec,tokens);
    execFileSync(resolve(oracle),[mode,String(positions)],{cwd:dir,stdio:'inherit'});
    files.check();
    const reference=join(dir,'reference'),pending=new Set(readdirSync(reference));
    const {provider,proof,capacity,laws,kernels,observeStep,observeScores}=realize();
    const graph=bindQwenText(spec,files.read,provider.contraction,laws).greedy;
    const steps=[];
    let samples,previous,token;
    const run=graph.probe(provider,(label,result,stage)=>{
      const path=[steps.length,stage,label].join('.');
      observeStep?.(steps.length,stage,label,result);
      if(!pending.delete(path))return;
      const data=Buffer.from(result.buffer,result.byteOffset,result.byteLength);
      const expected=readFileSync(join(reference,path));
      assert.equal(data.length,expected.length,path);
      if(!data.equals(expected)){
        const word=Math.floor(data.findIndex((x,j)=>x!==expected[j])/result.BYTES_PER_ELEMENT);
        throw Error(path+' disagrees at word '+word);
      }
      if(label==='output')observeScores?.(result,steps.length);
      samples.push({stage,label,words:result.length,digest:kappa(data)});
    },files.signal,kernels);
    for(let pos=0;pos<positions;pos++){
      files.check();
      const input=pos<tokens.length?tokens[pos]:token;
      samples=[];
      const start=performance.now();
      const {successor,output}=run(Uint32Array.of(input),previous);
      files.check();
      token=output[0];
      assert.equal(successor.position,pos);
      assert.ok(samples.some(s=>s.label==='token'));
      const words=samples.reduce((n,s)=>n+s.words,0);
      const {reads,bytes,reused,avoidedBytes,products,directBytes,stagedBytes}=provider.stats();
      assert.ok(directBytes>0);
      assert.equal(stagedBytes,0);
      console.error('position',pos,'selected',token,'words',words,'ms',performance.now()-start,
        JSON.stringify({capacity,reads,bytes,reused,avoidedBytes,products,directBytes,stagedBytes}));
      steps.push({input,token,predecessor:previous?.key??null,successor:successor.key,
        observations:samples.length,words,trace:identity(samples),
        scores:samples.find(s=>s.label==='output').digest});
      if(previous)run.release(previous);
      previous=successor;
    }
    run.release(previous);
    const {payloads}=run.stats();
    assert.equal(payloads.live+payloads.nodes,0);
    assert.equal(pending.size,0);
    files.close();
    assert.equal(provider.stats().poolLiveBytes,0);
    assert.throws(()=>run(Uint32Array.of(token),previous),/Inactive/);
    const source=path=>kappa(readFileSync(path));
    const referenceSource=identity(['tools/decoder-reference.cpp','tools/attention-reference.hpp','tools/trunk-reference.hpp'].map(source));
    return {profile:identity(profile),binding:graph.binding,...proof(referenceSource),tokens,steps};
  }finally{files.close();}
}

if(import.meta.main){
  const [build,folder,oracle]=process.argv.slice(2);
  const report=await compareTrunk(build,folder,oracle,'trunk',()=>{
    const module=readFileSync('dist/decoder.wasm');
    const wasm=new WebAssembly.Instance(new WebAssembly.Module(module)).exports;
    const capacity=process.availableMemory();
    return {provider:contractRows(wasm,capacity),capacity,proof:reference=>({wasm:kappa(module),reference})};
  });
  console.log(JSON.stringify(report,null,2));
}
