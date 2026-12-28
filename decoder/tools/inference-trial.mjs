// Each input directory contains only a UTF-8 prompt, native tokens and
// independent score arrays. Each Prism client conditions on its own output.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {trace} from '@opentelemetry/api';
import {createTelemetry} from '../src/telemetry.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {inference} from '../src/prism/inference.mjs';
import {returnedObservations,encodedArithmetic} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {openTrunk} from './import-trunk.mjs';
import control from '../prism/prompt-demand.json' with {type:'json'};
import direct from '../prism/semantic-trunk.json' with {type:'json'};
import factored from '../prism/factor-trunk.json' with {type:'json'};

export function observePrompt(host,graph,files,dir,sdk){
  const read=name=>readFileSync(join(dir,name));
  const prompt=read('inputs.txt').toString().trim().split(/\s+/).map(Number);
  assert.ok(prompt.length&&prompt.every(i=>Number.isSafeInteger(i)&&i===Uint32Array.of(i)[0]));
  const question=read('question.txt').toString();
  let scores;
  const watch=returnedObservations(['output'],(_,x)=>{assert.equal(scores,undefined);scores=x;});
  const client=new AbortController();
  const cursor=host.start(graph,watch,client.signal);
  const boundaries=[];
  function evaluate(name,action){
    const op=sdk.begin('prism.inference.'+name);
    try{
      scores=undefined;
      const before=cursor.stats(),input=files.stats();
      const start=performance.now(),result=action(),ms=performance.now()-start;
      const after=cursor.stats(),end=files.stats();
      const bytes=Buffer.from(scores.buffer,scores.byteOffset,scores.byteLength);
      assert.ok(bytes.equals(read(name+'.logits')),name+' logits differ from native');
      const token=scores.reduce((i,v,j)=>v>scores[i]?j:i,0);
      assert.equal(result.output[0],token);
      const delta=(a,b,keys)=>Object.fromEntries(keys.map(k=>[k,b[k]-a[k]]));
      const counters={...delta(before,after,['reads','bytes','avoidedBytes','products','inputBytes','hits','prefixPositions']),
        ...delta(input,end,['transportBytes','verifiedLeafBytes','verifiedLeaves','reuseProofBytes','fixedBytes',
          'fixedHitBytes','verifiedFixedLeaves','authenticationBytes'])};
      assert.equal(counters.hits,0);
      assert.equal(counters.transportBytes,counters.bytes+counters.authenticationBytes);
      assert.ok(after.poolLiveBytes<=after.poolCapacityBytes);
      const {position,key:successor}=result.successor;
      const sample={name,position,successor,token,words:scores.length,scores:kappa(bytes),ms,...counters,
        resident:after.mapping.resident,live:after.poolLiveBytes,grant:after.poolCapacityBytes};
      trace.getSpan(op.context).setAttributes({'prism.inference.provider':host.provider,'prism.inference.binding':graph.binding,
        'prism.inference.successor':successor,'prism.inference.ms':ms,
        ...Object.fromEntries(Object.entries(counters).map(([key,n])=>['prism.inference.'+key,n]))});
      op.end();
      console.error(host.provider.slice(-8),name,position,token,ms,counters.bytes,counters.avoidedBytes,sample.resident);
      boundaries.push(sample);
      return result;
    }catch(e){op.end('error');throw e;}
  }
  try{
    const first=evaluate('prompt',()=>cursor.prefill(prompt.map(id=>Uint32Array.of(id))));
    evaluate('continuation',()=>cursor.advance(first.output));
  }finally{cursor.close();}
  const {clients,rows,ops}=host.stats();
  const released=clients+rows.payloads.live+rows.payloads.nodes+rows.history.live+ops.stateBytes;
  assert.equal(released,0);
  return {question,prompt,boundaries,clients,causalBytes:rows.payloads.live+rows.history.live+ops.stateBytes};
}

export async function measureProvider(build,dirs,proof){
  const name=new Map([[direct,'direct'],[factored,'factored']]).get(proof);
  assert.ok(name);
  assert.ok(dirs.length);
  const module=readFileSync('dist/'+name+'-graph.wasm'),activation=readFileSync('dist/nonlinear.wasm');
  assert.equal(kappa(module),proof.wasm);
  assert.equal(proof.binding,control.binding);
  assert.equal(kappa(activation),control.activation);
  assert.equal(identity(await decoderRuntime('.')),control.runtime);
  const reference=kappa(readFileSync('tools/prompt-reference.cpp'));
  assert.equal(reference,control.reference);
  const sdk=createTelemetry();
  const open=sdk.begin('prism.checkpoint.open');
  const beginning=performance.now();
  const files=await openTrunk(build,process.availableMemory()).catch(error=>{open.end('error');throw error;});
  const opening={...files.stats(),ms:performance.now()-beginning};
  trace.getSpan(open.context).setAttributes(Object.fromEntries(Object.entries(opening)
    .map(([k,v])=>['prism.checkpoint.'+k,v])));
  open.end();
  let host;
  try{
    const graph=bindQwenText(files.spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
    assert.equal(graph.binding,control.binding);
    const family=inference([graph],[files]);
    const provider=family.describe(module,activation);
    const receipt=identity(proof),capacity=process.availableMemory();
    const evidence=family.requirements.map(r=>({requirement:r.key,receipt}));
    const verified=new Set();
    function verify(p,r,id){
      assert.equal(p,provider);
      assert.equal(id,receipt);
      assert.equal(r.key,identity({relation:r.relation,subject:r.subject}));
      assert.ok(!verified.has(r.key));
      verified.add(r.key);
      return true;
    }
    const start=performance.now();
    host=family.compare({module,activation,provider,capacity,evidence},verify,files.signal);
    assert.equal(verified.size,evidence.length);
    const admissionMs=performance.now()-start;
    const samples=[];
    for(const dir of dirs){
      const before=process.resourceUsage();
      const sample=observePrompt(host,graph,files,dir,sdk);
      const after=process.resourceUsage();
      const usage=Object.fromEntries(['userCPUTime','systemCPUTime','majorPageFault','minorPageFault',
        'fsRead','voluntaryContextSwitches','involuntaryContextSwitches'].map(k=>[k,after[k]-before[k]]));
      samples.push({...sample,usage,rss:process.memoryUsage.rss()});
    }
    const beforeClose=host.stats();
    files.close();
    assert.ok(host.signal.aborted);
    const released=host.stats().rows.poolLiveBytes;
    assert.equal(released,0);
    const {spans}=await sdk.snapshot();
    const attributes=spans.filter(s=>s.name.startsWith('prism.inference.')).map(s=>s.attributes);
    assert.equal(attributes.length,samples.flatMap(s=>s.boundaries).length);
    return {runtime:control.runtime,reference,receipt,binding:graph.binding,provider,capacity,
      subject:host.subject,authority:host.authority,obligations:verified.size,admissionMs,samples,
      opening,openAttributes:spans.find(s=>s.name==='prism.checkpoint.open').attributes,
      rows:beforeClose.rows,checkpoint:files.stats(),released,attributes};
  }finally{host?.close();files.close();await sdk.shutdown();}
}

if(import.meta.main){
  const [build,...dirs]=process.argv.slice(2);
  // The alternate lowering has equivalent results, but has not established
  // an end-to-end cost advantage. Keep the reference driver stable.
  console.log(JSON.stringify(await measureProvider(build,dirs,direct),null,2));
}
