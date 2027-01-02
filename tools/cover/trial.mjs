// Fresh Chromium per row. Use the real browser snapshot, gguf splitter,
// immutable directory and numerical receiver through the production grant.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {loadavg,freemem} from 'node:os';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {worker} from '../demand/outcomes.mjs';
import {replace} from '../ready/lower.mjs';
import {lower} from './site.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};
import reference from '../../prism/verification.json' with {type:'json'};
import request from '../../prism/fresh-request.json' with {type:'json'};
const [root,arm,task,out,folder]=process.argv.slice(2);
const work=resolve(root);
assert(['control','candidate'].includes(arm));
assert(['prefill','stream','lifecycle','damage','missing','gap'].includes(task));
const build=join(work,arm);
const dir='examples/main/overlay/src/lib/wllama';
const read=name=>JSON.parse(readFileSync(join(work,'results',name+'.json')));
const original=Object.fromEntries(['startup','weight-reader'].map(k=>[k,readFileSync(join(work,'control',dir,k+'.mjs'),'utf8')]));
const candidate=arm==='candidate';
const {compiled,binding}=candidate?lower(original,read('layout'),read('cover')):{compiled:original,binding:prior.binding};
for(const [k,source] of Object.entries(compiled))
  assert.equal(identity(readFileSync(join(build,dir,k+'.mjs'),'utf8')),identity(source));
const artifact=readFileSync(join(build,'esm/wasm/wllama.wasm'));
assert.deepEqual(worker(build),prior.worker);
assert.equal(createHash('sha256').update(artifact).digest('hex'),prior.wasmSha256);
const url=new URL('../probe-browser.mjs?coverage',import.meta.url);
if(folder)copyFileSync('src/prism/volume.mjs',join(build,'volume.mjs'));
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=Buffer.from(r.source).toString();
  const edit=(a,b)=>{s=replace(s,a,b);};
  edit("const { Wllama } = await import('./runtime.js');","const entered=performance.now();const { Wllama } = await import('./runtime.js');");
  if(folder){
    edit("'/runtime.js': 'esm/index.js',","'/volume.mjs':'volume.mjs', '/runtime.js': 'esm/index.js',");
    edit('setInputFiles(filenames)','setInputFiles('+JSON.stringify(['prism.img','site/catalog.json','site/headers.bin'].map(p=>resolve(folder,p)))+')');
    edit("const blobs = [...document.querySelector('input').files];",`
      const {mountVolume}=await import('./volume.mjs');
      const blobs=await mountVolume(model,...document.querySelector('input').files,${JSON.stringify(pin)});`);
  }
  edit('const snapshot = await verifiedSnapshot({',`
    const checking=performance.now();
    if(${task==='gap'}){
      const data=await blobs[0].slice(0,1).arrayBuffer();
      new Uint8Array(data)[0]^=1;
      blobs[0]=new Blob([data,blobs[0].slice(1)]);
    }
    const snapshot = await verifiedSnapshot({`);
  edit('const plan = await planPages(snapshot, gguf);','const checked=performance.now();const plan=await planPages(snapshot,gguf);');
  const load='await w.loadModel(weights, { ...options, readWeight: reader.send });';
  const settle=candidate?'reader.settleFixed()':'0';
  if(task==='damage'){
    const {output}=read('layout');
    edit(load,`let damaged;
      const headers=new Map(${JSON.stringify(output.map(s=>[s.name,s.header]))});
      const send=Object.assign(async(...args)=>{
        const result=await reader.send(...args);
        if(!damaged&&args[1]>=headers.get(args[3])){
          const data=new Uint8Array(result.buffer);
          damaged=data.length;data[data.length-1]^=1;
        }
        return result;
      },reader.send);
      try{await w.loadModel(weights,{...options,readWeight:send});}
      catch(e){return {damaged,reason:String(e)};}
      throw Error('Corrupted loader transfer accepted');`);
  }else if(task==='missing')edit(load,'reader.settleFixed();throw Error("Missing obligations accepted");');
  else edit(load,`const loading=performance.now();${load}
    const joint=${settle};
    const ready=performance.now();
    const times={mountMs:checking-entered,verifyMs:checked-checking,loadMs:ready-loading,readyMs:ready-entered,
      preflight:snapshot.verifiedBytes,joint,loaderBytes:reader.stats().sourceBytes};`);
  edit('if (profile) return { prefill:', 'if (profile) return {times,prefill:');
  edit('return { firstMs, first, totalMs,','return { times,firstMs, first, totalMs,');
  s=s.replaceAll('const lease = reader.grant(','const lease = await reader.grant(');
  return {...r,source:s};
}});
const {probeBrowser}=await import(url).finally(()=>hook.deregister());
const pressure=()=>({load:loadavg(),freeBytes:freemem()});
const before=pressure(),start=performance.now();
const options={build,artifact,vector:task==='stream'?request:reference.vector,tokens:reference.coding.prompt,trial:reference.control?.vector};
if(task==='prefill')options.trace=()=>{};
if(task==='stream')options.sample=()=>{};
const save=value=>writeFileSync(out,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
if(['missing','gap'].includes(task)){
  const reason=task==='gap'?'Fixed extent identity mismatch':'Incomplete fixed cover';
  await assert.rejects(probeBrowser(options),new RegExp(reason));
  save({task,reason});
}else{
  const {output,unused}=await probeBrowser(options);
  const wallMs=performance.now()-start;
  assert.deepEqual(unused,[]);
  if(task==='damage'){
    assert(output.damaged>0);
    assert.match(output.reason,/Weight frame address mismatch/);
    save({task,bytes:output.damaged,reason:'Weight frame address mismatch'});
  }else if(task==='lifecycle'){
    const runs={};
    for(const [key,run] of Object.entries(prior.runs)){
      const {receipt,result}=output[key];
      assert.deepEqual(receipt.usage,run.usage);
      const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
      assert.deepEqual(scores,run.scores);
      runs[key]={usage:receipt.usage,scores,sourceBytes:receipt.costs.sourceBytes};
    }
    save(runs);
  }else{
    const {times,activation}=output;
    const {receipt,result}=output.prefill??output;
    const {sourceBytes,runtimePeakBytes,transportPeakBytes,verificationBytes,leafReads,unconfirmed}=receipt.costs;
    const scores=result?.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
    if(task==='prefill')assert.deepEqual(scores,reference.coding.native);
    const counters=Object.fromEntries(["routeMacs","routeCoefficients","transportColumns","transportWaitMicros","transportLeadMicros","operandPlaceMicros","operandEarlyBytes","proofJobs","poolCapacityBytes","poolPeakBytes","hashMicros","waitMicros"].map(key=>[key,receipt.costs[key]]));
    const row={arm,task,counters,volume:!!folder,binding:identity(binding),before,after:pressure(),wallMs,...times,
      elapsedMs:output.prefill?.elapsedMs??output.totalMs,firstMs:output.firstMs,workers:activation.workers,
      usage:receipt.usage,scores,text:output.text,sourceBytes,runtimePeakBytes,transportPeakBytes,verificationBytes,leafReads,unconfirmed};
    save(row);
    console.log(row);
  }
}
