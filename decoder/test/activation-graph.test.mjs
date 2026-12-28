import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {rowImplementation} from '../src/prism/rows.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {museDecoder,arithmetic} from '../src/prism/decoders.mjs';
import {activationGraph,activationLaws} from '../src/prism/activation-graph.mjs';
import {bindTransition,contractRows,encodedArithmetic} from '../src/prism/transition.mjs';
import layers from '../prism/activation-layers.json' with {type:'json'};
import trunk from '../prism/activation-trunk.json' with {type:'json'};
import baseline from '../prism/decoder-comparison.json' with {type:'json'};
import profile from '../prism/provider-trajectory.json' with {type:'json'};
import boundary from '../prism/provider-boundary.json' with {type:'json'};
import measured from '../prism/trunk-reference.json' with {type:'json'};
import native from '../prism/trunk-native.json' with {type:'json'};
import cpu from '../prism/encoded-comparison.json' with {type:'json'};
import reference from '../prism/trunk-model.json' with {type:'json'};

const activation=readFileSync('dist/activation-graph.wasm');
const portable=readFileSync('dist/encoded-graph.wasm');
const ordered=readFileSync('dist/decoder.wasm');
const capacity=process.availableMemory();

function bind(desc){
  const config={h:2,ff:2,d:2,heads:1,groups:1,k:2,q:2,epsilon:1e-5,postEpsilon:1e-8,
    queryScale:1,theta:0,initial:[null,null],window:2};
  const weights=new Map(desc.program.ports.map(p=>{
    const shape=p.axes.map(()=>2);
    const data=shape.length===1?new Float32Array(2):Float32Array.of(1,0,0,1);
    return [p.role,{shape,format:0,bytes:data.byteLength,address:identity({shape,values:[...data]}),
      read:(offset,n)=>new Uint8Array(data.buffer,offset,n)}];
  }));
  return bindTransition(desc,config,weights);
}
function session(profile,artifact){
  const desc=museDecoder().specialize(profile,activationLaws);
  const bound=bind(desc);
  const provider=identity({binding:bound.binding,arithmetic:profile,wasm:kappa(artifact),
    runtime,rowImplementation,activation:kappa(activation)});
  const trusted=new Map(bound.requirements.map(r=>[r.key,identity({test:provider,key:r.key})]));
  const verify=(p,r,address)=>p===provider&&trusted.get(r.key)===address;
  const candidate={module:artifact,provider,activation,capacity,
    evidence:[...trusted].map(([requirement,receipt])=>({requirement,receipt}))};
  const open=(c=candidate)=>bound.session(c,verify,undefined,new AbortController().signal);
  assert.throws(()=>open({...candidate,activation:undefined}),/activation/);
  assert.throws(()=>open({...candidate,activation:activation.subarray(1)}),/Unverified/);
  assert.throws(()=>open({...candidate,module:activation}),/Unverified/);
  return open();
}

test('verified portable continuation accepts a new instance and refuses another numerical domain',()=>{
  const data=new Map(),roots=new Set(),controller=new AbortController();
  const lease={scope:'private',capacity,signal:controller.signal,
    authorize:({action,subject})=>action==='retain'||roots.has(subject),
    put:(k,v)=>{if(data.has(k))return false;data.set(k,v);return true;},get:k=>data.get(k)};
  const run=session(encodedArithmetic,portable);
  const a=Float32Array.of(1,2),b=Float32Array.of(2,1);
  const first=run(a),pin=run.retain(first.successor,lease),expected=run(b,first.successor);
  run.close();
  const next=session(encodedArithmetic,portable);
  assert.throws(()=>next.restore(pin.address,lease),/Unauthorized/);
  roots.add(pin.address);
  const foreign=session(arithmetic,ordered);
  assert.throws(()=>foreign.restore(pin.address,lease),/extent/);
  foreign.close();
  const restored=next.restore(pin.address,lease);
  assert.deepEqual(restored.output,first.output);
  assert.deepEqual(restored.successor,first.successor);
  assert.equal(next.stats().products,0);
  assert.equal(next.stats().reads,0);
  assert.equal(next.stats().activation.rms,0);
  assert.deepEqual(next(b,restored.successor),expected);
  controller.abort();
  assert.throws(()=>next(b,restored.successor),/Revoked/);
  next.close();
});

test('activation and packet spans are bounded and disjoint from their sources',()=>{
  const kernels=activationGraph(activation,capacity);
  const n=kernels.stats().resident;
  assert.throws(()=>activationGraph(activation,n-1),/Invalid/);
  assert.throws(()=>activationGraph(activation,n).reserve(n),/Invalid/);
  const x=Float32Array.of(2,3,7,9),gate=Float32Array.of(-1,3,0,1);
  const y=kernels.hyper(x,gate,0.5,new Float32Array(2)),sig=kernels.sigmoid(gate);
  for(let i=0;i<y.length;i++)assert.equal(y[i],Math.fround(
    Math.fround(Math.fround(x[i]*sig[i])+Math.fround(x[i+2]*sig[i+2]))*0.5));
  const prior=x.slice(),pair=gate.subarray(0,2);
  kernels.advance([pair,pair,Float32Array.of(-1),Float32Array.of(0.5)],x,pair,{d:2,heads:1,groups:1});
  assert.deepEqual(x,prior);
  assert.throws(()=>kernels.normalize(x,3,1,new Float32Array(x.length)),/Invalid/);
  const m=new WebAssembly.Module(portable);
  assert.deepEqual(WebAssembly.Module.imports(m),[]);
  const guest=new WebAssembly.Instance(m).exports;
  assert.throws(()=>contractRows(guest,capacity,arithmetic),/ABI/);
  assert.throws(()=>guest.project(0,2,guest.__heap_base.value,1,guest.__heap_base.value),WebAssembly.RuntimeError);
  assert.equal(guest.input_bytes(8,1),0);
  assert.equal(guest.input_bytes(-2,1),0);
});

test('real checkpoint activation comparisons are scoped by graph, binary and arithmetic',()=>{
  assert.equal(layers.control,identity(baseline));
  assert.equal(layers.activation,kappa(activation));
  // Bind the archived measurement to the graph that produced it.
  const {modelKappa,...source}=reference;
  assert.equal(identity(source),modelKappa);
  assert.equal(modelKappa,measured.modelKappa);
  assert.equal(layers.provider,source.facets.desiredState.runtime.native.providerSha256);
  assert.equal(trunk.plugin,layers.provider);
  assert.equal(trunk.activation,layers.activation);
  assert.equal(trunk.control,identity(cpu));
  assert.equal(trunk.contraction,cpu.contraction);
  assert.notEqual(trunk.binding,cpu.binding);
  assert.deepEqual(trunk.laws,activationLaws);
  assert.deepEqual(layers.laws,activationLaws);
  for(const name of ['qwen','muse']){
    assert.notEqual(layers[name].binding,baseline[name].binding);
    assert.equal(layers[name].steps.length,baseline[name].steps.length);
    assert.ok(layers[name].stats.rms&&layers[name].stats.sigmoid);
  }
  assert.ok(layers.qwen.stats.delta&&layers.qwen.stats.hyper);
  assert.deepEqual(trunk.steps.map(x=>x.words),cpu.steps.map(x=>x.words));
});

test('vTensor projections recover the packaged first projection, with separate full-state identities',()=>{
  assert.equal(profile.wasm,kappa(portable));
  assert.equal(profile.activation,kappa(activation));
  assert.equal(profile.contraction,encodedArithmetic);
  assert.equal(profile.plugin,layers.provider);
  assert.equal(profile.control,identity(cpu));
  assert.equal(profile.native,identity(measured));
  assert.deepEqual(profile.laws,activationLaws);
  assert.notEqual(profile.binding,trunk.binding);
  assert.notEqual(profile.binding,cpu.binding);
  assert.equal(boundary.observer,kappa(readFileSync('tools/provider-observe.cpp')));
  assert.equal(boundary.control,identity(measured));
  assert.equal(boundary.input,profile.steps[0].input);
  const observations=boundary.observations;
  assert.ok(observations.hc_attn_down_inject.cpu.different>0);
  for(const field of ['hc_attn.normalized','hc_attn.scaled','hc_attn_down_inject','hc_attn_up','attn_qkv_gate','conv']){
    const sample=observations[field];
    assert.equal(sample.portable.different,0);
    assert.equal(sample.portable.result,sample.reference);
  }
  assert.deepEqual(profile.steps.map(s=>s.token),native.rows.map(s=>s.native));
  for(const [i,s] of profile.steps.entries()){
    assert.equal(s.input,native.rows[i].input);
    assert.equal(s.predecessor,profile.steps[i-1]?.successor??null);
    assert.ok(s.words>=cpu.steps[i].words&&s.observations>=cpu.steps[i].observations);
    assert.notEqual(s.successor,cpu.steps[i].successor);
    assert.notEqual(s.successor,trunk.steps[i].successor);
    assert.equal(profile.samples[i].samePrefix,true);
    assert.ok(Number.isFinite(profile.samples[i].value));
  }
});
