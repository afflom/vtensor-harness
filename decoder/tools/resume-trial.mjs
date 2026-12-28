// Public completion fixtures only. A second process receives a capability
// and the suffix. Its command and input contain no prefix activations.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,openSync,closeSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {trace} from '@opentelemetry/api';
import {createTelemetry} from '../src/telemetry.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {observeOperands} from '../src/prism/operand-residency.mjs';
import {contractRows,returnedObservations,encodedArithmetic} from '../src/prism/transition.mjs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {openTrunk} from './import-trunk.mjs';
import {directory} from './checkpoint-directory.mjs';
import direct from '../prism/semantic-trunk.json' with {type:'json'};
import factored from '../prism/factor-trunk.json' with {type:'json'};
import control from '../prism/prompt-demand.json' with {type:'json'};

const [build,addon,full,prefix,root]=process.argv.slice(2);
const read=(dir,file)=>readFileSync(join(dir,file));
const tokens=dir=>read(dir,'inputs.txt').toString().trim().split(/\s+/).map(Number);
if(!root){
  const prefixIds=tokens(prefix),ids=tokens(full);
  assert.ok(prefixIds.length&&ids.length>prefixIds.length);
  assert.deepEqual(ids.slice(0,prefixIds.length),prefixIds);
  assert.ok(ids.every(id=>Number.isSafeInteger(id)&&id===Uint32Array.of(id)[0]));
  const suffix=ids.slice(prefixIds.length);
  const scope=identity({purpose:'public continuation test',prefix:prefixIds});
  const store=mkdtempSync(join(tmpdir(),'prism-resume-'));
  try{
    const child=(dir,request)=>{
      const path=join(store,dir?'initial':'next');
      writeFileSync(path,JSON.stringify({...request,scope,suffix}),{flag:'wx',mode:0o600});
      const fd=openSync(path,'r');
      try{
        execFileSync(process.execPath,[fileURLToPath(import.meta.url),build,addon,full,dir,store],
          {stdio:[fd,'ignore','inherit']});
        const report=JSON.parse(read(store,'report'));
        rmSync(join(store,'report'));
        return report;
      }finally{closeSync(fd);rmSync(path);}
    };
    const original=child(prefix,{prefix:prefixIds});
    const restored=child('',{pin:original.pin});
    const project=r=>r.events.map(({key,position,token})=>({key,position,token}));
    assert.deepEqual(project(restored),project(original));
    console.log(JSON.stringify({runtime:control.runtime,reference:control.reference,
      observer:kappa(readFileSync('tools/operand-pages.cpp')),fixed:JSON.parse(readFileSync('prism/fixed-root.json')).fixed,
      prefix:prefixIds,suffix,original,restored},null,2));
  }finally{rmSync(store,{recursive:true,force:true});}
}else{
const task=JSON.parse(readFileSync(0,'utf8'));
const resume=!!task.pin;
const proof=resume?factored:direct;
const wasm=readFileSync('dist/'+(resume?'factored':'direct')+'-graph.wasm');
const activation=readFileSync('dist/nonlinear.wasm');
assert.equal(kappa(wasm),proof.wasm);
assert.equal(kappa(activation),proof.activation);
assert.equal(identity(await decoderRuntime('.')),control.runtime);
assert.equal(kappa(readFileSync('tools/prompt-reference.cpp')),control.reference);
const missing=createRequire(import.meta.url)(resolve(addon));
const sdk=createTelemetry();
const begin=performance.now();
const files=await openTrunk(build,process.availableMemory());
try{
  const opening=files.stats();
  const graph=bindQwenText(files.spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
  assert.equal(graph.binding,control.binding);
  const capacity=process.availableMemory();
  const kernels=activationGraph(activation,capacity,nonlinearLaws);
  const guest=new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports;
  const view=observeOperands(guest,missing);
  const provider=contractRows(view.api,capacity,encodedArithmetic);
  let scores;
  const watch=returnedObservations(['output'],(_,v)=>{assert.equal(scores,undefined);scores=v;});
  const run=graph.probe(provider,watch,files.signal,kernels);
  const preparationMs=performance.now()-begin;
  const events=[];
  function stats(){
    const {reads,products,avoidedBytes,hits,prefixPositions}=run.stats();
    const {transportBytes,verifiedLeafBytes,requestedBytes,fixedBytes,verifiedFixedLeaves,
      fixedHitBytes,authenticationBytes,verificationMicros,ioMicros}=files.stats();
    return {reads,products,avoidedBytes,hits,prefixPositions,transportBytes,verifiedLeafBytes,requestedBytes,
      fixedBytes,verifiedFixedLeaves,fixedHitBytes,authenticationBytes,verificationMicros,ioMicros,
      ...view.stats(),majorFaults:process.resourceUsage().majorPageFault};
  }
  function step(name,action,reference){
    const span=sdk.begin('prism.resume.'+name);
    try{
      files.check();
      scores=undefined;
      const prior=stats(),start=performance.now(),result=action(),ms=performance.now()-start;
      const counts=Object.fromEntries(Object.entries(stats()).map(([k,v])=>[k,v-prior[k]]));
      files.check();
      assert.equal(counts.transportBytes,counts.requestedBytes+counts.authenticationBytes);
      const {key,position}=result.successor;
      const record={name,key,position,token:result.output[0],ms,...counts};
      if(reference){
        const data=Buffer.from(scores.buffer,scores.byteOffset,scores.byteLength);
        assert.ok(data.equals(read(...reference)),name+' differs from native');
        assert.equal(record.token,scores.reduce((i,x,j)=>x>scores[i]?j:i,0));
        Object.assign(record,{words:scores.length,scores:kappa(data)});
      }else assert.equal(scores,undefined);
      const rows=run.stats();
      assert.ok(rows.poolLiveBytes<=rows.poolCapacityBytes);
      record.live=rows.poolLiveBytes;
      events.push(record);
      trace.getSpan(span.context).setAttributes(Object.fromEntries(Object.entries(record)
        .map(([k,v])=>['prism.resume.'+k,v])));
      span.end();
      console.error(name,position,ms,counts.products,counts.missingBytes);
      return result;
    }catch(e){span.end('error');throw e;}
  }
  const inputs=ids=>ids.map(id=>Uint32Array.of(id));
  let pin=task.pin,costs;
  try{
    const lease=directory(root,{scope:task.scope,signal:files.signal,capacity,
      authorize:({subject,binding,action})=>binding===graph.binding&&(resume?
        subject===pin.address&&(action==='restore'||action==='consume'):
        action==='retain'&&subject===events[0]?.key)});
    let first;
    if(resume){
      first=step('restore',()=>run.restore(pin.address,lease));
      assert.equal(first.successor.key,pin.key);
      assert.equal(first.equivalent,pin.equivalent);
      costs=first.costs;
      assert.equal(events[0].products+events[0].reads+events[0].calls+events[0].transportBytes,0);
    }else{
      first=step('prefix',()=>run.prefill(inputs(task.prefix)),[prefix,'prompt.logits']);
      const receipt=run.retain(first.successor,lease);
      costs=receipt.costs;
      pin={address:receipt.address,key:first.successor.key,equivalent:receipt.equivalent};
    }
    const tail=step('suffix',()=>run.prefill(inputs(task.suffix),first.successor),[full,'prompt.logits']);
    run.release(first.successor);
    const next=step('continuation',()=>run(tail.output,tail.successor),[full,'continuation.logits']);
    run.release(tail.successor);
    run.release(next.successor);
  }finally{run.close();}
  const released=provider.stats().poolLiveBytes+kernels.stats().stateBytes;
  assert.equal(released,0);
  const {spans}=await sdk.snapshot();
  const attributes=spans.filter(s=>s.name.startsWith('prism.resume.')).map(s=>s.attributes);
  assert.equal(attributes.length,events.length);
  writeFileSync(join(root,'report'),JSON.stringify({wasm:proof.wasm,binding:graph.binding,opening,capacity,preparationMs,
    pin,costs,events,attributes,released}),{flag:'wx',mode:0o600});
}finally{files.close();await sdk.shutdown();}
}
