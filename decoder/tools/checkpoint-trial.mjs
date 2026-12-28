// Two independent guests, one open checkpoint, no prior scores as inputs.
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {directory} from './checkpoint-directory.mjs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {trace} from '@opentelemetry/api';
import {createTelemetry} from '../src/telemetry.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {product} from '../src/prism/qwen.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {contractRows,returnedObservations,encodedArithmetic} from '../src/prism/transition.mjs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {openTrunk,importTrunk} from './import-trunk.mjs';
import {openShards} from './trunk-reader.mjs';
import control from '../prism/prompt-demand.json' with {type:'json'};
import profile from '../prism/trunk.json' with {type:'json'};

const [build,dir,reopen,pin]=process.argv.slice(2);
assert.equal(Boolean(reopen),Boolean(pin));
const reference=control.samples.find(s=>s.prefix).boundaries;
const module=readFileSync('dist/direct-graph.wasm'),activation=readFileSync('dist/nonlinear.wasm');
assert.equal(kappa(module),control.wasm);
assert.equal(kappa(activation),control.activation);
assert.equal(identity(await decoderRuntime('.')),control.runtime);
const compiled=new WebAssembly.Module(module);
const sdk=createTelemetry();
const timed=async(name,action)=>{
  const span=sdk.begin('prism.checkpoint.'+name);
  try{
    const start=performance.now(),data=await action(),ms=performance.now()-start;
    trace.getSpan(span.context).setAttributes({'prism.checkpoint.root':product.root,
      'prism.checkpoint.ms':ms,...Object.fromEntries(Object.entries(data.costs)
        .map(([k,n])=>['prism.checkpoint.'+k,n]))});
    span.end();
    console.error(name,ms,data.costs);
    return {...data,ms};
  }catch(e){span.end('error');throw e;}
};
let files,scratch;
try{
  const admission=await timed('open',async()=>{
    files=await openTrunk(build,process.availableMemory());
    return {costs:files.stats()};
  });
  const graph=bindQwenText(files.spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
  assert.equal(graph.binding,control.binding);
  const capacity=process.availableMemory();
  function execute(storage){
    const scope=identity({purpose:'checkpoint demand comparison',binding:graph.binding,prompt:control.prompt});
    const lease=storage&&directory(storage,{scope,signal:files.signal,capacity,
      authorize:({action,binding,subject})=>binding===graph.binding&&
        (pin?(action==='restore'||action==='consume')&&subject===pin:action==='retain'&&subject===reference[0].successor)});
    let retained,restored;
    files.check();
    const before=files.stats();
    const kernels=activationGraph(activation,capacity,nonlinearLaws);
    const provider=contractRows(new WebAssembly.Instance(compiled).exports,capacity,encodedArithmetic);
    const answers=[];
    let logits;
    const run=graph.probe(provider,returnedObservations(['output'],(_,x)=>{logits=x;}),files.signal,kernels);
    try{
      function evaluate(expected,action){
        logits=undefined;
        const prior=run.stats(),start=performance.now(),step=action(),ms=performance.now()-start;
        const scores=Buffer.from(logits.buffer,logits.byteOffset,logits.byteLength);
        assert.ok(scores.equals(readFileSync(join(dir,expected.name+'.logits'))));
        const stats=run.stats();
        const result={position:step.successor.position,successor:step.successor.key,token:step.output[0],
          scores:kappa(scores),words:logits.length,products:stats.products-prior.products,hits:stats.hits-prior.hits};
        for(const [k,v] of Object.entries(result))assert.equal(v,expected[k],k);
        answers.push({...result,ms});
        return step;
      }
      let first;
      if(pin){
        const start=performance.now();
        first=run.restore(pin,lease);
        const {reads,products}=run.stats();
        restored={reads,products,ms:performance.now()-start,equivalent:first.equivalent,
          bytes:first.payload,costs:first.costs};
        assert.equal(products,0);
        assert.equal(reads,0);
        assert.equal(files.stats().requestedBytes,0);
        assert.equal(first.successor.key,reference[0].successor);
        assert.equal(first.output[0],reference[0].token);
      }else{
        first=evaluate(reference[0],()=>run.prefill(control.prompt.map(id=>Uint32Array.of(id))));
        if(lease)retained=run.retain(first.successor,lease);
      }
      const next=evaluate(reference[1],()=>run(first.output,first.successor));
      run.release(first.successor);
      run.release(next.successor);
      files.check();
    }finally{run.close();}
    assert.equal(provider.stats().poolLiveBytes,0);
    assert.equal(kernels.stats().stateBytes,0);
    const costs=Object.fromEntries(Object.entries(files.stats()).map(([k,v])=>[k,v-before[k]]));
    return {costs,answers,retained,restored};
  }
  if(pin){
    const resumed=await timed('resume',()=>execute(reopen));
    const {spans}=await sdk.snapshot();
    writeFileSync(join(reopen,'resumed.json'),JSON.stringify({admission,resumed,
      attributes:spans.filter(s=>s.name.startsWith('prism.checkpoint.')).map(s=>s.attributes)}),
      {flag:'wx',mode:0o600});
  }else{
    scratch=mkdtempSync(join(tmpdir(),'prism-public-'));
    const first=await timed('first',execute);
    const second=await timed('second',()=>execute(scratch));
    assert.ok(first.costs.verifiedLeafBytes>0&&second.costs.reuseProofBytes>0);
    assert.equal(second.costs.verifiedLeafBytes,0);
    files.close();
    // The new process gets no model descriptors, prefix scores or live proofs.
    execFileSync(process.execPath,[process.argv[1],build,dir,scratch,second.retained.address],
      {stdio:'inherit'});
    const child=JSON.parse(readFileSync(join(scratch,'resumed.json')));
    assert.equal(child.resumed.restored.equivalent,second.retained.equivalent);
    // Separate, stricter control. This order can favor the full read via the OS cache.
    const full=await timed('full',async()=>{
      const lease=await openShards();
      try{
        const {report}=await importTrunk(build);
        assert.deepEqual(report,profile);
        lease.check();
        return {costs:{hashedBytes:product.size}};
      }finally{lease.close();}
    });
    const {spans}=await sdk.snapshot();
    const attributes=spans.filter(s=>s.name.startsWith('prism.checkpoint.')).map(s=>s.attributes);
    assert.equal(attributes.length,4);
    console.log(JSON.stringify({runtime:control.runtime,reference:identity(control),root:product.root,
      catalog:product.catalog,capacity,admission,first,second,child,full,attributes},null,2));
  }
}finally{
  files?.close();
  if(scratch)rmSync(scratch,{recursive:true,force:true});
  await sdk.shutdown();
}
