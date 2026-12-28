// Preserve only the approved projection guest. Two separately admitted
// activation providers must independently execute the reference graph.
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {trace} from '@opentelemetry/api';
import {createTelemetry} from '../src/telemetry.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {returnedObservations,encodedArithmetic} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {inference} from '../src/prism/inference.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {openTrunk} from './import-trunk.mjs';
import {directory} from './checkpoint-directory.mjs';
import before from '../prism/equations-trunk.json' with {type:'json'};
import after from '../prism/planes-trunk.json' with {type:'json'};
import profile from '../prism/coverage-profile.json' with {type:'json'};
import control from '../prism/frontier.json' with {type:'json'};

const [build,prefix,full]=process.argv.slice(2);
const read=(dir,name)=>readFileSync(join(dir,name));
const ids=path=>read(path,'inputs.txt').toString().trim().split(/\s+/).map(Number);
const {head,tail,scope,replay}=control;
assert.deepEqual(ids(prefix),head);
assert.deepEqual(ids(full),[...head,...tail]);
assert.equal(identity(await decoderRuntime('.')),runtime);
assert.equal(kappa(readFileSync('tools/prompt-reference.cpp')),control.reference);
assert.equal(before.binding,after.binding);
assert.equal(before.wasm,after.wasm);
assert.notEqual(before.activation,after.activation);
const module=readFileSync('dist/compiled-graph.wasm');
assert.equal(kappa(module),before.wasm);
const sdk=createTelemetry(),start=performance.now();
const files=await openTrunk(build,process.availableMemory());
const root=mkdtempSync(join(tmpdir(),'prism-projections-'));
try{
  const graph=bindQwenText(files.spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
  assert.equal(graph.binding,before.binding);
  assert.equal(identity(graph.requirements),profile.requirements);
  const capacity=process.availableMemory(),keeper=new AbortController();
  const admissions=[],grants=new Map(),events=[];
  const family=inference([graph],[files],{capacity,signal:keeper.signal,scope,authorize:request=>{
    const {subject,provider,verified}=request;
    assert.equal(subject,family.subject);
    assert.equal(request.scope,scope);
    assert.equal(request.capacity,capacity);
    assert.ok(!verified&&grants.has(provider));
    admissions.push(request);
    return true;
  }});
  const preparation={micros:Math.ceil((performance.now()-start)*1000),bytes:files.stats().transportBytes};
  const inputs=list=>list.map(x=>Uint32Array.of(x));
  let pin;
  function execute(proof,file){
    const initial=!pin;
    const activation=readFileSync(file);
    assert.equal(kappa(activation),proof.activation);
    const provider=family.describe(module,activation);
    const span=sdk.begin('prism.projection.session');
    const opening=performance.now(),life=new AbortController();
    const host=family.calibrate({module,activation,capacity},request=>{
      assert.equal(request.scope,'comparison');
      assert.equal(request.binding,graph.binding);
      assert.equal(request.provider,provider);
      assert.equal(request.requirements,profile.requirements);
      const receipt=identity(proof);
      grants.set(provider,receipt);
      return {...request,signal:life.signal,receipt};
    },life.signal);
    let scores;
    const cursor=host.start(graph,returnedObservations(['output'],(_,x)=>{
      assert.equal(scores,undefined);scores=x;
    }),life.signal);
    const admissionMicros=Math.ceil((performance.now()-opening)*1000);
    const store=directory(root,{scope,capacity,signal:life.signal,
      authorize:r=>!r.verified&&r.binding===graph.binding&&r.scope===scope&&(initial?
        r.action==='retain'&&r.subject===replay.pin.key:
        r.subject===pin.address&&(r.action==='restore'||r.action==='consume'))});
    function step(kind,execute,reference,expected){
      const op=sdk.begin('prism.projection.'+kind);
      scores=undefined;
      const prior=cursor.stats(),input=files.stats(),t=performance.now();
      const result=execute();
      const micros=Math.ceil((performance.now()-t)*1000);
      const end=files.stats(),next=cursor.stats();
      const delta=(a,b,keys)=>Object.fromEntries(keys.map(k=>[k,b[k]-a[k]]));
      const event={kind,micros,provider,position:result.successor.position,
        key:result.successor.key,token:result.output[0],
        ...delta(prior,next,['products','reads','bytes','avoidedBytes','reused','stagedBytes','directBytes','hits']),
        ...delta(input,end,['transportBytes','authenticationBytes','verifiedLeafBytes','verifiedLeaves','verifiedFixedLeaves']),
        resident:next.mapping.resident,live:next.poolLiveBytes,limit:next.poolCapacityBytes};
      assert.equal(event.key,expected.key);
      assert.equal(event.position,expected.position);
      assert.equal(event.token,expected.token);
      assert.equal(event.bytes+event.authenticationBytes,event.transportBytes);
      assert.ok(event.live<=event.limit);
      if(reference){
        const data=Buffer.from(scores.buffer,scores.byteOffset,scores.byteLength);
        assert.ok(data.equals(read(...reference)),kind+' differs from native');
        event.scores=kappa(data);
        event.words=scores.length;
        assert.equal(event.scores,expected.scores);
        assert.equal(event.products,expected.products);
      }else{
        assert.equal(scores,undefined);
        assert.equal(event.reads+event.products+event.transportBytes,0);
        assert.equal(result.equivalent,pin.equivalent);
        event.stateBytes=result.costs.readBytes;
      }
      events.push(event);
      trace.getSpan(op.context).setAttributes(Object.fromEntries(Object.entries(event).map(([k,v])=>['prism.projection.'+k,v])));
      op.end();
      console.error(kind,micros,event.products,event.transportBytes,event.avoidedBytes);
      return result;
    }
    let write;
    try{
      if(initial){
        const first=step('prefix',()=>cursor.prefill(inputs(head)),[prefix,'prompt.logits'],replay.events[0]);
        const {address,equivalent,costs}=cursor.retain(store);
        pin={address,equivalent,key:first.successor.key};
        assert.deepEqual(pin,replay.pin);
        write=costs;
      }else{
        step('restore',()=>cursor.restore(pin.address,store),null,replay.events[0]);
        const next=step('suffix',()=>cursor.prefill(inputs(tail)),[full,'prompt.logits'],replay.events[1]);
        step('continuation',()=>cursor.advance(next.output),[full,'continuation.logits'],replay.events[2]);
      }
    }finally{life.abort();}
    assert.ok(host.signal.aborted&&cursor.signal.aborted);
    const {clients,rows,ops}=host.stats();
    const released=clients+rows.payloads.live+rows.payloads.nodes+rows.history.live+ops.stateBytes;
    assert.equal(released,0);
    const held=family.residence();
    assert.ok(!held.occupied&&held.resident>0);
    assert.equal(held.resident,rows.mapping.resident);
    trace.getSpan(span.context).setAttributes({'prism.projection.provider':provider,
      'prism.projection.authority':host.authority,'prism.projection.address':held.coordinate,
      'prism.projection.live':held.live,'prism.projection.resident':held.resident,
      'prism.projection.admission':admissionMicros});
    span.end();
    return {provider,authority:host.authority,activation:proof.activation,proof:identity(proof),
      admissionMicros,released,held,write};
  }
  const first=execute(before,'dist/equations.wasm');
  const second=execute(after,'dist/planes.wasm');
  assert.notEqual(first.provider,second.provider);
  assert.notEqual(first.authority,second.authority);
  assert.equal(first.held.coordinate,second.held.coordinate);
  keeper.abort();
  const retired=family.residence();
  assert.equal(retired.live+retired.resident,0);
  const {spans}=await sdk.snapshot();
  const attributes=spans.filter(s=>s.name.startsWith('prism.projection.')).map(s=>s.attributes);
  assert.equal(attributes.length,events.length+admissions.length);
  console.log(JSON.stringify({runtime,capacity,preparation,module:after.wasm,binding:graph.binding,scope,pin,
    first,second,retired,events,admissions,attributes},null,2));
}finally{
  files.close();
  rmSync(root,{recursive:true,force:true});
  await sdk.shutdown();
}
