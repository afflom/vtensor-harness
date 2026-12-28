// Probe the numerical contract on isolated, authenticated layer operands.
// This test harness cannot grant a model permission to serve requests.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {bindTransition,contractRows} from '../src/prism/transition.mjs';
import {museDecoder,qwenRecurrentDecoder,arithmetic} from '../src/prism/decoders.mjs';
import {importMuse} from './import-muse.mjs';
import archive from '../prism/muse/headers.json' with {type:'json'};
import qwen from '../prism/qwen.json' with {type:'json'};
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
const bytes=x=>new Uint8Array(x.buffer,x.byteOffset,x.byteLength);
function load(dir,w){
  const path=join(dir,w.role);
  assert.equal(identity({sha256:w.source,offset:w.offset,bytes:w.bytes}),w.address);
  const data=readFileSync(path);
  assert.equal(data.length,w.bytes);
  assert.equal(createHash('sha256').update(data).digest('hex'),w.sha256);
  const read=(offset,n)=>{
    assert.ok(offset>=0&&n>0&&offset+n<=w.bytes);
    return data.subarray(offset,offset+n);
  };
  return {...w,read};
}
function configuration(dir,weights,config){
  const lines=weights.map(w=>[w.role,w.format==='BF16'?-1:w.format,w.bytes,...w.shape].join(' '));
  writeFileSync(join(dir,'weights.txt'),lines.join('\n')+'\n');
  writeFileSync(join(dir,'settings.txt'),Object.entries(config).filter(([,v])=>typeof v==='number')
    .map(([k,v])=>k+' '+v).join('\n')+'\n');
}
export async function trial(base,spec,name,graph,wasm,reference,count,kernels,observeState){
  const dir=join(base,name),{config,weights}=spec[name];
  const sources=name==='muse'?archive.files:qwen.shards;
  const inputs=new Map();
  for(const w of weights){
    assert.ok(sources.some(file=>file.sha256===w.source));
    assert.ok(!inputs.has(w.role));
    inputs.set(w.role,load(dir,w));
  }
  assert.equal(inputs.size,graph.program.ports.length);
  const contract=bindTransition(graph,config,inputs);
  const expected=join(dir,'reference');
  mkdirSync(expected,{recursive:true});
  configuration(dir,weights,config);
  const tests=Array.from({length:count},(_,step)=>{
    const n=graph.program.inputs[0].axes.reduce((n,a)=>n*config[graph.axes[graph.program.axisOrder[a]]],1);
    const x=Float32Array.from({length:n},(_,i)=>Math.sin((step+1)*(i+1)));
    writeFileSync(join(dir,step+'.input'),bytes(x));
    return x;
  });
  if(reference)execFileSync(reference,[name,String(count)],{cwd:dir,stdio:'inherit'});
  // Account for executable scale expansion and live workspaces. The
  // retained-payload grant comes from the host, not checkpoint size.
  const guest=new WebAssembly.Instance(wasm).exports;
  const capacity=process.availableMemory();
  const dot=contractRows(guest,capacity);
  const steps=[];
  let prior,tokens,routes;
  const transport=[];
  const run=contract.probe(dot,(label,result)=>{
    assert.ok(!Object.hasOwn(tokens,label));
    const data=bytes(result);
    if(reference){
      const check=readFileSync(join(expected,steps.length+'.'+label));
      assert.equal(check.length,data.length,label);
      if(!check.equals(data)){
        const v=new result.constructor(check.buffer,check.byteOffset,result.length);
        const i=result.findIndex((x,i)=>!Object.is(x,v[i]));
        throw Error(name+' position '+steps.length+' '+label+' ['+i+'] '+result[i]+' != '+v[i]);
      }
    }
    const operation=graph.program.plan[graph.labels.indexOf(label)]?.key;
    if(operation&&graph.program.plan.some(p=>p.select?.indices===operation))
      routes.push([operation,Array.from(result)]);
    tokens[label]={words:result.length,kappa:kappa(data)};
  },undefined,kernels);
  try{
    for(const x of tests){
      tokens={};routes=[];
      const {output,successor}=run(x,prior);
      observeState?.('expanded',run,successor,output);
      assert.equal(successor.position,steps.length);
      assert.notEqual(successor.key,prior?.key);
      steps.push({routes,input:kappa(bytes(x)),predecessor:prior?.key??null,
        activations:tokens,output:kappa(bytes(output)),successor:successor.key});
      const {reads,bytes:transported,reused,avoidedBytes,products,inputBytes}=dot.stats();
      transport.push({reads,bytes:transported,reused,avoidedBytes,products,inputBytes});
      if(prior)run.release(prior);
      prior=successor;
      console.error(name,'position',successor.position,steps.at(-1).output);
    }
    assert.throws(()=>run(tests[0],{...prior}),/predecessor/);
    // No history may be silently reused in a newly opened sequence.
    run.release(prior);
    if(kernels){
      const fused=contract.probe(dot,undefined,undefined,kernels);
      let state;
      for(const [i,x] of tests.entries()){
        const {successor,output}=fused(x,state);
        const recovered=observeState?.('fused',fused,successor,output);
        assert.equal(successor.key,steps[i].successor);
        assert.equal(kappa(bytes(output)),steps[i].output);
        if(state)fused.release(state);
        if(recovered){
          assert.deepEqual(recovered,successor);
          fused.release(successor);
          state=recovered;
        }else state=successor;
      }
      fused.release(state);
    }
    const single=contract.probe(dot,undefined,undefined,kernels);
    const cold=single(tests.at(-1));
    single.release(cold.successor);
    const {payloads}=dot.stats();
    assert.equal(payloads.live+payloads.nodes,0);
    assert.notEqual(kappa(bytes(cold.output)),steps.at(-1).output);
  }finally{dot.close();inputs.clear();}
  assert.equal(dot.stats().poolLiveBytes,0);
  console.error(name,'transport',JSON.stringify({capacity,transport}));
  return {definition:graph.program.definition,binding:contract.binding,requirements:identity(contract.requirements),
    successors:graph.program.successors,operands:weights.length,steps};
}
if(import.meta.main){
  const [base,path,ref]=process.argv.slice(2);
  const spec=JSON.parse(readFileSync(join(base,'operands.json')));
  assert.deepEqual(spec,JSON.parse(readFileSync('prism/decoder-operands.json')));
  const artifact=readFileSync(path),wasm=await WebAssembly.compile(artifact);
  assert.deepEqual(WebAssembly.Module.imports(wasm),[]);
  const decoder=museDecoder(),recurrent=qwenRecurrentDecoder();
  assert.equal(decoder.program.definition,importMuse(archive).report.templates.find(x=>x.name==='decoder').definition);
  const count=spec.qwen.config.kernel+1;
  const report={arithmetic,layer:spec.layer,wasm:kappa(artifact),reference:ref?identity(
    ['tools/decoder-reference.cpp','tools/attention-reference.hpp','tools/trunk-reference.hpp'].map(p=>kappa(readFileSync(p)))):null};
  for(const [name,graph] of [['qwen',recurrent],['muse',decoder]]){
    report[name]=await trial(resolve(base),spec,name,graph,wasm,ref&&resolve(ref),count);
  }
  console.log(JSON.stringify(report,null,2));
}
