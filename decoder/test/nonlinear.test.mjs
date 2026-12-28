import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {encodeHalf,decodeHalf,leastNormal} from '../src/prism/half.mjs';
import {activationGraph,nonlinearLaws,activationLaws} from '../src/prism/activation-graph.mjs';
import {qwenAttentionDecoder,qwenRecurrentDecoder,museDecoder} from '../src/prism/decoders.mjs';
import {encodedArithmetic} from '../src/prism/transition.mjs';
import layers from '../prism/nonlinear-layers.json' with {type:'json'};
import baseline from '../prism/decoder-comparison.json' with {type:'json'};
import measured from '../prism/trunk-reference.json' with {type:'json'};
import native from '../prism/trunk-native.json' with {type:'json'};
import report from '../prism/semantic-trunk.json' with {type:'json'};
import profile from '../prism/trunk.json' with {type:'json'};
import model from '../prism/harness-model.json' with {type:'json'};
import reference from '../prism/trunk-model.json' with {type:'json'};

const activation=readFileSync('dist/nonlinear.wasm');
const capacity=process.availableMemory();
const digest=file=>kappa(readFileSync(file));

test('all finite binary16 words survive storage, including subnormals and signed zero',()=>{
  const codes=[];
  for(let bits=0;bits<2**16;bits++){
    if((bits&0x7c00)===0x7c00)assert.throws(()=>decodeHalf(bits),/Nonfinite/);
    else codes.push(bits);
  }
  assert.deepEqual(encodeHalf(Float32Array.from(codes,decodeHalf)),Uint16Array.from(codes));
  assert.equal(decodeHalf(1),2**-24);
  assert.equal(decodeHalf(0x400),leastNormal);
  assert.ok(Object.is(decodeHalf(0x8000),-0));
  assert.deepEqual([...encodeHalf(Float32Array.of(2**-25,3*2**-25,leastNormal-2**-25,
    1+2**-11,1+3*2**-11,65504))],[0,2,0x400,0x3c00,0x3c02,0x7bff]);
  for(const value of [65520,-65520,Infinity,-Infinity,NaN])
    assert.throws(()=>encodeHalf(Float32Array.of(value)),/Unrepresentable/);
  assert.throws(()=>encodeHalf(new Uint32Array(1)),/binary32/);
});

test('numeric grants distinguish guests, rotate only declared pairs and respect row boundaries',()=>{
  assert.throws(()=>activationGraph(activation,capacity,activationLaws),/Invalid/);
  assert.throws(()=>activationGraph(readFileSync('dist/activation-graph.wasm'),capacity,nonlinearLaws),/Invalid/);
  const k=activationGraph(activation,capacity,nonlinearLaws);
  const x=Float32Array.of(1,2,3,4,5,6,7,8);
  const y=k.spectrum(x,4,2,profile.parameters.attention.theta,1);
  assert.notEqual(y[0],x[0]);
  assert.deepEqual([...y.slice(2,4),...y.slice(6)],[3,4,7,8]);
  assert.throws(()=>k.spectrum(x,4,3,1,0),/Invalid/);
  assert.throws(()=>k.spectrum(x,4,2,1,2**31),/Invalid/);
  assert.throws(()=>k.pivotWeight(1),/Invalid/);
  assert.equal(k.pivotWeight(0),1);
  assert.throws(()=>k.softmax(x,3),/Invalid/);
  for(const op of ['softmax','silu']){
    const separate=[...k[op](x.slice(0,4),4),...k[op](x.slice(4),4)];
    assert.deepEqual([...k[op](x,4)],separate);
  }
});

test('online attention replaces only its own score and probability rows',()=>{
  for(const indexed of [false,true]){
    const original=qwenAttentionDecoder(indexed);
    const graph=original.specialize(encodedArithmetic,nonlinearLaws);
    const operations=graph.program.plan.map(p=>JSON.parse(p.meaning));
    assert.notEqual(original.program.definition,graph.program.definition);
    assert.ok(original.labels.includes('scores')&&original.labels.includes('attention.softmax'));
    for(const label of ['scores','attention.softmax'])assert.ok(!graph.labels.includes(label));
    for(const [label,op] of [['kv','appendHalf'],['query.rotary','spectrum'],
      ['attention','onlineMean'],['probabilities','softmax']]){
      const meaning=operations[graph.labels.indexOf(label)];
      assert.equal(meaning.primitive,op);
      assert.equal(meaning.arithmetic,nonlinearLaws[op]);
    }
    assert.equal(graph.labels.includes('visible'),indexed);
    assert.equal(graph.program.successors.length,original.program.successors.length);
  }
});

test('two independently replayed decoder layers bind the same nonlinear guest and different state',()=>{
  assert.equal(layers.control,identity(baseline));
  // Bind the archived measurement to the graph that produced it.
  const {modelKappa,...source}=reference;
  assert.equal(identity(source),modelKappa);
  assert.equal(modelKappa,measured.modelKappa);
  assert.equal(layers.provider,source.facets.desiredState.runtime.native.providerSha256);
  assert.equal(layers.activation,kappa(activation));
  assert.equal(layers.guest,digest('dist/direct-graph.wasm'));
  assert.equal(layers.guest,report.wasm);
  assert.notEqual(layers.guest,baseline.wasm);
  assert.deepEqual(layers.laws,nonlinearLaws);
  assert.equal(layers.reference,identity(['decoder-reference.cpp','trunk-reference.hpp','attention-reference.hpp',
    'activation-reference.hpp','activation-reference.patch','nonlinear-reference.patch'].map(p=>digest('tools/'+p))));
  for(const [name,build] of [['qwen',qwenRecurrentDecoder],['muse',museDecoder]]){
    const result=layers[name];
    assert.equal(result.definition,build().specialize(undefined,nonlinearLaws).program.definition);
    assert.notEqual(result.binding,baseline[name].binding);
    assert.equal(result.steps.length,baseline[name].steps.length);
    assert.ok(result.stats.swiglu&&result.stats.softmax);
    for(const [i,step] of result.steps.entries()){
      assert.equal(step.predecessor,result.steps[i-1]?.successor??null);
      assert.ok(Object.keys(step.activations).length>0);
    }
  }
});

test('complete text trajectory covers every declared layer and every vocabulary score',()=>{
  // The measured projection belongs to its original release. Check every
  // numerical field against the current service, including log probabilities.
  assert.equal(report.native,identity(measured));
  assert.deepEqual(native,{...measured,modelKappa:model.modelKappa,
    executableSha256:JSON.parse(readFileSync('prism/verification.json')).executableSha256});
  assert.equal(report.contraction,encodedArithmetic);
  assert.equal(report.wasm,digest('dist/direct-graph.wasm'));
  assert.equal(report.activation,kappa(activation));
  assert.deepEqual(report.laws,nonlinearLaws);
  for(const file of ['trace-trunk.cpp','trace-prism.mjs','compare-semantic.mjs'])
    assert.equal(report.sources[file],digest('tools/'+file));
  const cfg=profile.parameters,n=cfg.layers-cfg.predictions;
  const count=cfg.recurrent.slice(0,n).reduce((s,r,i)=>s+2+(r?1:4+Number(!!cfg.compression[i])),0);
  assert.equal(report.comparisons.length,native.rows.length);
  assert.equal(report.steps.length,native.rows.length);
  assert.ok(report.stats.spectrum&&report.stats.swiglu&&report.stats.delta);
  for(const [i,row] of native.rows.entries()){
    const step=report.steps[i],match=report.comparisons[i];
    assert.equal(step.input,row.input);
    assert.equal(step.token,row.native);
    // The legacy API rounds log probabilities separately. The comparator
    // checks the raw native logits byte for byte before normalization.
    assert.ok(Number.isFinite(step.logprob)&&step.logprob<=0);
    assert.match(step.scores,/^blake3:[0-9a-f]{64}$/);
    assert.equal(match.position,i);
    assert.equal(match.tensors,count);
    assert.ok(match.words>match.logits&&match.logits>0);
    assert.match(match.root,/^blake3:[0-9a-f]{64}$/);
  }
});
