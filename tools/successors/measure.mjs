// Replay the published worker and GGUF probe with independent disclosures.
// RC 14 cannot admit overlapping grants. Its valid serial order is the
// numerical and latency control. The candidate receives the whole demand.
import {registerHooks} from 'node:module';
import {join,resolve} from 'node:path';
import {mkdirSync,symlinkSync,writeFileSync,rmSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {lower} from './site.mjs';
import {lower as previous} from '../activation/site.mjs';
import {verifyModule} from '../worker-identity.mjs';
import {deployed} from '../equations/verify.mjs';
import {identity} from '../../src/prism/intent.mjs';
import prior from '../../prism/activation/browser.json' with {type:'json'};
import reference from '../../prism/verification.json' with {type:'json'};

async function requests(w,reader,plan,vector,trial){
  const {concurrent,winner}=trial;
  const start=performance.now(),order=[];
  const inputs={cold:vector,extend:{...vector,prompt:[...vector.prompt,winner]},
    resample:{...vector,logit_bias:{[winner]:false}}};
  async function run(name){
    const submitted=performance.now();
    const body=structuredClone(inputs[name]);
    const lease=await reader.grant(body,plan.context);
    const started=performance.now();
    order.push(name);
    if(lease.cachePrompt===false)body.cache_prompt=false;
    const result=await w.createCompletion(body);
    lease.chunk(result);
    const {usage,costs,providerKappa,outcome}=lease.finish('ok');
    const {sourceBytes,hashMicros,localMicros,unconfirmed,transportPeakBytes,leafReads}=costs;
    const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
    return {name,usage,providerKappa,outcome,scores,sourceBytes,leafReads,unconfirmed,transportPeakBytes,
      hashMicros,localMicros,waitMs:started-submitted,computeMs:performance.now()-started,throughMs:performance.now()-start};
  }
  const names=Object.keys(inputs);
  const rows=[];
  if(concurrent)rows.push(...await Promise.all(names.map(run)));
  else for(const name of names)rows.push(await run(name));
  return {rows,elapsedMs:performance.now()-start,order};
}
const url=new URL('../probe-browser.mjs?successors',import.meta.url);
const hook=registerHooks({load(path,context,next){
  const result=next(path,context);
  if(path!==url.href)return result;
  const text=Buffer.from(result.source).toString();
  const match=/          if \(fresh\) \{[\s\S]*?(?=\n        \} finally \{)/;
  assert.equal(text.split(match).length,2);
  return {...result,source:text.replace(match,()=>
    '          return {activation,trial:await ('+requests.toString()+')(w,reader,plan,vector,trial)};')};
}});
const {probeBrowser}=await import(url);
hook.deregister();
export async function measure(build,variant,concurrent,fixture){
  const dir=mkdtempSync(join(tmpdir(),'prism-successors-'));
  try{
    const overlay='examples/main/overlay/src/lib/wllama',ui='examples/main/.build/ui/apps/chat';
    for(const path of [overlay,ui])mkdirSync(join(dir,path),{recursive:true});
    for(const path of ['esm','check-gguf.mjs',ui+'/node_modules',overlay+'/shards.mjs',overlay+'/harness.wasm'])
      symlinkSync(join(build,path),join(dir,path));
    assert.deepEqual(verifyModule(dir,reference.modelKappa),prior.worker);
    for(const [name,body] of Object.entries(variant.compiled))writeFileSync(join(dir,overlay,name+'.mjs'),body);
    const {prompt,scores}=fixture;
    const start=performance.now();
    const {output,unused}=await probeBrowser({build:dir,artifact:deployed(),vector:{...reference.vector,prompt},
      trial:{concurrent,winner:scores[0][0]}});
    const wallMs=performance.now()-start;
    assert.deepEqual(unused,[]);
    for(const row of output.trial.rows){
      if(row.name==='cold')assert.deepEqual(row.scores,scores);
      if(prompt===reference.vector.prompt)assert.deepEqual(row.scores,prior.runs[row.name].scores);
      assert.equal(row.providerKappa,prior.activation.providerKappa);
      assert.equal(row.outcome,'ok');
      assert.equal(row.unconfirmed,0);
    }
    return {host:identity(variant.compiled),concurrent,workers:output.activation.workers,wallMs,...output.trial};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main){
  const [before,after]=await Promise.all([previous(),lower()]);
  const fixtures={point:{prompt:reference.vector.prompt,scores:prior.runs.cold.scores},
    coding:{prompt:reference.coding.prompt,scores:reference.coding.native}};
  const fixture=fixtures[process.argv[3]];
  assert.ok(fixture);
  for(const host of [before,after,after,before]){
    const row=await measure(resolve(process.argv[2]),host,host===after,fixture);
    console.log(JSON.stringify(row));
  }
}
