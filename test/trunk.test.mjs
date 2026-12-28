import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {contractRows,bindTransition} from '../src/prism/transition.mjs';
import {qwenAttentionDecoder,qwenRecurrentDecoder,qwenReadout,qwenTextInput,
  tokenConditioning,greedySelection} from '../src/prism/decoders.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import profile from '../prism/trunk.json' with {type:'json'};
import comparison from '../prism/trunk-comparison.json' with {type:'json'};
import model from '../prism/harness-model.json' with {type:'json'};
import checkpoint from '../prism/qwen.json' with {type:'json'};

const wasm=readFileSync('dist/decoder.wasm');
test('the admitted checkpoint composes every main-path tensor through greedy readout',()=>{
  assert.equal(profile.root,checkpoint.root);
  const {parameters:p,layout,deferred}=profile;
  const count=p.layers-p.predictions;
  const blocks=[qwenTextInput()];
  const recurrent=qwenRecurrentDecoder(),indexed=qwenAttentionDecoder(true),dense=qwenAttentionDecoder(false);
  for(let i=0;i<count;i++){
    if(p.embedding.layers.includes(i))blocks.push(tokenConditioning());
    blocks.push(p.recurrent[i]?recurrent:p.compression[i]?indexed:dense);
  }
  blocks.push(qwenReadout(),greedySelection());
  assert.equal(layout.length,blocks.length);
  for(const [i,{program}] of blocks.entries()){
    assert.equal(layout[i].definition,program.definition);
    assert.equal(layout[i].ports,program.ports.length);
  }
  for(const name of deferred){
    const n=Number(name.split('.')[1]);
    assert.ok(n>=count&&n<p.layers);
  }
  assert.equal(profile.count,deferred.length+layout.reduce((n,e)=>n+e.ports,0));
  const bindings=layout.map(e=>e.binding);
  assert.equal(profile.logits,identity({composition:bindings.slice(0,-1)}));
  assert.equal(profile.greedy,identity({composition:bindings}));
});

test('prediction and all-position reference observations belong to this graph',()=>{
  const {tokens,steps}=comparison;
  assert.equal(comparison.profile,identity(profile));
  const seal=model.facets.desiredState.execution.decoderConformance.qwenText;
  assert.deepEqual(seal,{source:profile.root,logits:profile.logits,greedy:profile.greedy,
    requirements:profile.requirements,reference:comparison.reference,profile:comparison.profile});
  assert.equal(comparison.binding,profile.greedy);
  assert.equal(comparison.wasm,kappa(wasm));
  assert.equal(comparison.reference,identity(['tools/decoder-reference.cpp','tools/attention-reference.hpp','tools/trunk-reference.hpp']
    .map(s=>kappa(readFileSync(s)))));
  const p=profile.parameters,trunk=p.layers-p.predictions;
  assert.equal(tokens.length,p.embedding.ngram);
  assert.ok(steps.length>Math.max(...p.compression,p.kernel,tokens.length));
  for(const [i,row] of steps.entries()){
    assert.equal(row.input,i<tokens.length?tokens[i]:steps[i-1].token);
    assert.equal(row.predecessor,steps[i-1]?.successor??null);
    assert.ok(Number.isSafeInteger(row.token)&&row.token>=0);
    // Input, scores, prediction, each conditioning index and output,
    // each residual, selection and two states, plus each QSA visibility.
    const indexed=p.compression.slice(0,trunk).filter(Boolean).length;
    assert.equal(row.observations,3+2*p.embedding.layers.length+4*trunk+indexed);
    assert.ok(row.words>0);
    for(const key of ['trace','scores','successor'])assert.match(row[key],/^blake3:[0-9a-f]{64}$/);
  }
});

test('indexed attention includes the unfinished tail, ranks complete pools and keeps causal order',()=>{
  const description=qwenAttentionDecoder(true);
  const config={initial:[null,null,null],h:2,streams:1,wide:2,lo:1,joined:2,mean:1,
    d:2,groups:1,heads:1,inner:2,key:2,qgate:4,ff:2,shared:2,expert:2,slot:1,
    idx:2,idxHeads:1,idxQ:2,rotary:2,theta:0,epsilon:1e-6,pool:2,top:2};
  const weights=new Map(description.program.ports.map(p=>{
    const shape=p.axes.map(a=>config[description.axes[description.program.axisOrder[a]]]);
    const values=new Float32Array(shape.reduce((n,x)=>n*x,1));
    if(p.role.includes('norm'))values.fill(1);
    if(['indexer.q_proj.weight','indexer.k_proj.weight'].includes(p.role))values.set([1,0,0,1]);
    return [p.role,{shape,bytes:values.byteLength,format:0,address:identity({shape,values:[...values]}),
      read:(at,n)=>new Uint8Array(values.buffer,at,n)}];
  }));
  const engine=new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports;
  const dot=contractRows(engine,engine.memory.buffer.byteLength);
  const stages=[];
  const step=bindTransition(description,config,weights).probe(dot,(name,row)=>{
    if(name==='visible')stages.push([...row]);
  });
  const first=step(Float32Array.of(1,0));
  const second=step(Float32Array.of(1,0),first.successor);
  const third=step(Float32Array.of(-1,0),second.successor);
  const fourth=step(Float32Array.of(-1,0),third.successor);
  step(Float32Array.of(1,0),fourth.successor);
  step(Float32Array.of(-1,0),fourth.successor);
  assert.deepEqual(stages,[[0],[0,1],[0,1,2],[2,3],[0,1,4],[2,3,4]]);
  step.close();
});
