// The independent executable tokenizes the public fixture. No native
// prediction, score, state or selection is used as an input to Prism.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {trace} from '@opentelemetry/api';
import {createTelemetry} from '../src/telemetry.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {identity} from '../src/prism/intent.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {contractRows,observations,returnedObservations,encodedArithmetic} from '../src/prism/transition.mjs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {openShards} from './trunk-reader.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {importTrunk} from './import-trunk.mjs';
import profile from '../prism/trunk.json' with {type:'json'};
import control from '../prism/semantic-trunk.json' with {type:'json'};

const [build,dir]=process.argv.slice(2);
const read=file=>readFileSync(join(dir,file));
const prompt=read('inputs.txt').toString().trim().split(/\s+/).map(Number);
assert.ok(prompt.length>1&&prompt.every(id=>Number.isSafeInteger(id)&&id>=0&&id===Uint32Array.of(id)[0]));
assert.equal(identity(await decoderRuntime('.')),runtime);
const module=readFileSync('dist/direct-graph.wasm'),activation=readFileSync('dist/nonlinear.wasm');
assert.equal(kappa(module),control.wasm);
assert.equal(kappa(activation),control.activation);
const compiled=new WebAssembly.Module(module);
const telemetry=createTelemetry();
const start=performance.now();
const files=await openShards();
try{
  const {spec,report}=await importTrunk(build);
  assert.deepEqual(report,profile);
  const graph=bindQwenText(spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
  assert.equal(graph.binding,control.binding);
  const admissionMs=performance.now()-start;
  const capacity=process.availableMemory();
  const samples=[];
  function trial(prefix){
    files.check();
    const kernels=activationGraph(activation,capacity,nonlinearLaws);
    const provider=contractRows(new WebAssembly.Instance(compiled).exports,capacity,encodedArithmetic);
    const watch=prefix?returnedObservations:observations;
    let observed=0,logits;
    const run=graph.probe(provider,watch(['output'],(_,value)=>{logits=value;observed++;}),files.signal,kernels);
    const boundaries=[];
    function measure(name,action){
      const before=run.stats(),span=telemetry.begin('prism.decoder.'+name);
      let result;
      logits=undefined;
      try{
        files.check();
        const begin=performance.now();
        result=action();
        const micros=Math.ceil((performance.now()-begin)*1000);
        files.check();
        const stats=run.stats();
        assert.ok(stats.poolLiveBytes<=stats.poolCapacityBytes);
        const {output,successor}=result;
        const scores=Buffer.from(logits.buffer,logits.byteOffset,logits.byteLength);
        assert.ok(scores.equals(read(name+'.logits')),name+' differs from independent native scores');
        const token=logits.reduce((i,v,j)=>v>logits[i]?j:i,0);
        assert.equal(output[0],token);
        const delta=Object.fromEntries(['reads','bytes','avoidedBytes','products','activations','inputBytes',
          'prefixPositions','undemanded','hits'].map(k=>[k,stats[k]-before[k]]));
        assert.equal(delta.hits,0);
        const mapping=Object.fromEntries(['extensions','expanded','planned'].map(k=>[k,stats.mapping[k]-before.mapping[k]]));
        trace.getSpan(span.context).setAttributes({'prism.binding':graph.binding,
          'prism.decoder.successor':successor.key,'prism.decoder.positions':delta.prefixPositions,
          'prism.decoder.undemanded':delta.undemanded,'prism.decoder.products':delta.products,
          'prism.decoder.transport_bytes':delta.bytes,'prism.decoder.micros':micros,
          'prism.mapping.extensions':mapping.extensions,'prism.mapping.expanded':mapping.expanded,
          'prism.mapping.planned':mapping.planned});
        span.end();
        boundaries.push({name,position:successor.position,successor:successor.key,token,
          scores:kappa(scores),words:logits.length,micros,...delta,mapping,peak:stats.poolPeakBytes});
      }catch(error){span.end('error');throw error;}
      return result;
    }
    try{
      const first=measure('prompt',()=>run.prefill(prompt.map(id=>Uint32Array.of(id))));
      assert.equal(observed,prefix?1:prompt.length);
      const next=measure('continuation',()=>run(first.output,first.successor));
      run.release(first.successor);
      run.release(next.successor);
      const {payloads,history}=run.stats();
      assert.equal(payloads.live+history.live+kernels.stats().stateBytes,0);
    }finally{run.close();}
    assert.equal(provider.stats().poolLiveBytes,0);
    samples.push({prefix,observed,boundaries});
    console.error(prefix?'causal':'all',boundaries.map(b=>[b.micros,b.products,b.bytes]));
  }
  // Counterbalance order. Both arms get fresh guests and one capacity grant.
  for(const prefix of [false,true,true,false])trial(prefix);
  const [reference]=samples;
  for(const {prefix,boundaries} of samples){
    for(const [i,item] of boundaries.entries()){
      const full=reference.boundaries[i];
      for(const key of ['position','successor','token','scores','words'])assert.equal(item[key],full[key]);
      if(prefix&&!i)assert.ok(item.products<full.products&&item.undemanded>0);
      else assert.equal(item.products,full.products);
    }
  }
  const {spans}=await telemetry.snapshot();
  const attributes=spans.filter(s=>s.name.startsWith('prism.decoder.')).map(s=>s.attributes);
  assert.equal(attributes.length,samples.flatMap(s=>s.boundaries).length);
  console.log(JSON.stringify({runtime,reference:kappa(readFileSync('tools/prompt-reference.cpp')),
    prompt,question:read('question.txt').toString(),binding:graph.binding,wasm:kappa(module),
    activation:kappa(activation),admissionMs,capacity,samples,attributes},null,2));
}finally{files.close();await telemetry.shutdown();}
