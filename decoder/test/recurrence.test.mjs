import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {activationGraph,nonlinearLaws,recurrence} from '../src/prism/activation-graph.mjs';
import {beginFrame,stateView} from '../src/prism/recurrent-state.mjs';
import {relinearize,moves} from '../tools/relinearize.mjs';
import {qwenRecurrentDecoder} from '../src/prism/decoders.mjs';
import {bindTransition,contractRows,observations} from '../src/prism/transition.mjs';
import {identity} from '../src/prism/intent.mjs';
import {lowerRecurrence} from '../tools/derive-recurrence.mjs';
import costs from '../prism/recurrence-costs.json' with {type:'json'};
import layers from '../prism/nonlinear-layers.json' with {type:'json'};
import control from '../prism/transport-control.json' with {type:'json'};
import trunk from '../prism/semantic-trunk.json' with {type:'json'};
import restart from '../prism/semantic-restart.json' with {type:'json'};
import model from '../prism/trunk.json' with {type:'json'};

const capacity=process.availableMemory();
const activation=readFileSync('dist/nonlinear.wasm');
const guest=readFileSync('dist/activation-graph.wasm');
const kernels=()=>activationGraph(activation,capacity,nonlinearLaws);
const sample=(n,phase)=>Float32Array.from({length:n},(_,i)=>Math.sin(i+phase));
const bytes=x=>Buffer.from(x.buffer,x.byteOffset,x.byteLength);

test('one recurrence derives the addressed state path and the exact readout',()=>{
  assert.equal(lowerRecurrence(recurrence),readFileSync('prism/products/recurrence.rs','utf8'));
  for(const readout of [['roundExactDot32','key','unknown'],['mul32','key','gain'],['eval',0]])
    assert.throws(()=>lowerRecurrence({...recurrence,readout}),/Invalid/);
  const abi=new WebAssembly.Instance(new WebAssembly.Module(activation)).exports;
  for(const offsets of [[0,32],[32,32],[32,33],[32,-1]])assert.equal(abi.causal(4,...offsets,0,1),0);
});

test('branching, growth and address reuse preserve live recurrence and reject expired extents',()=>{
  const k=kernels(),reference=activationGraph(guest,capacity);
  const shape={d:37,heads:12,groups:3}, {d,heads,groups}=shape;
  const n=d*d*heads;
  const scratch=d*(d+4);
  k.reserve(scratch);
  const initial=sample(n,3),prior=initial.slice();
  function step(input,source,phase){
    const frame=beginFrame(k,[n],n=>assert.ok(n<=capacity));
    const inputs=[sample(d*groups,phase),sample(d*heads,phase+1),
      sample(heads,phase+2),sample(heads,phase+3)];
    const query=sample(d*groups,phase+4);
    const expected=reference.advance(inputs,source,query,shape);
    const {state,output}=frame.advance(inputs,input,query,shape);
    assert.deepEqual(bytes(output),bytes(expected.output));
    assert.deepEqual(bytes(stateView(state)),bytes(expected.state));
    return {frame,state,copy:expected.state};
  }
  const parent=step(initial,prior,0);
  const size=k.stats().resident;
  const left=step(parent.state,parent.copy,1);
  const right=step(parent.state,parent.copy,2);
  assert.ok(k.stats().resident>size);
  assert.deepEqual(initial,prior);
  assert.deepEqual(stateView(parent.state),parent.copy);
  assert.deepEqual(stateView(left.state),left.copy);
  assert.notDeepEqual(left.copy,right.copy);
  left.frame.release();
  const other=step(right.state,right.copy,3);
  assert.throws(()=>stateView(left.state),/Invalid recurrent extent/);
  assert.deepEqual(stateView(right.state),right.copy);
  assert.equal(k.stats().importedStateBytes,prior.byteLength);
  assert.equal(k.stats().residentInputBytes,3*prior.byteLength);
  assert.equal(k.stats().peakStateBytes,3*prior.byteLength);
  for(const branch of [right,parent,other])branch.frame.release();
  assert.equal(k.stats().stateBytes,0);
  assert.throws(()=>beginFrame(k,[n],()=>{throw Error('Denied');}),/Denied/);
  assert.equal(k.stats().stateBytes,0);
  const tight=activationGraph(activation,size,nonlinearLaws);
  tight.reserve(scratch);
  assert.throws(()=>beginFrame(tight,[n,n],()=>{}),/capacity/);
  assert.equal(tight.stats().stateBytes,0);
});

function graph(observer,signal,access,order){
  const original=qwenRecurrentDecoder().specialize(undefined,nonlinearLaws);
  const desc=order?relinearize(original,order):original;
  const cfg={h:2,streams:1,wide:2,lo:1,joined:2,mean:1,d:2,groups:1,heads:2,inner:4,
    key:2,qkvz:12,ba:4,channels:8,kernel:2,ff:2,expert:2,slot:1,shared:2,epsilon:1e-6,
    initial:[null,8,8]};
  const weights=new Map(desc.program.ports.map((p,i)=>{
    const shape=p.axes.map(a=>cfg[desc.axes[desc.program.axisOrder[a]]]);
    const x=sample(shape.reduce((a,b)=>a*b),i);
    return [p.role,{shape,format:0,bytes:x.byteLength,address:identity({i,shape,values:[...x]}),
      read:(at,n)=>{access?.(p.role);return new Uint8Array(x.buffer,at,n);}}];
  }));
  const contract=bindTransition(desc,cfg,weights);
  const rows=contractRows(new WebAssembly.Instance(new WebAssembly.Module(readFileSync('dist/decoder.wasm'))).exports,capacity);
  return contract.probe(rows,observer,signal,kernels());
}

test('releasing an ancestor leaves both branches usable and restored state re-enters the same graph',()=>{
  const run=graph(),other=graph(),a=sample(2,1),b=sample(2,2);
  const root=run(a).successor,left=run(b,root),right=run(a,root);
  const store=new Map(),signal=new AbortController().signal;
  const lease={scope:'test',signal,capacity,authorize:()=>true,get:id=>store.get(id),
    put:(id,v)=>{if(store.has(id))return false;store.set(id,v);return true;}};
  const receipt=run.retain(left.successor,lease);
  run.release(root);
  assert.throws(()=>run(a,root),/Unbound/);
  const renewed=run(a).successor;
  assert.equal(renewed.key,root.key);
  assert.notEqual(renewed,root);
  // Restore cannot leave live guest allocations after a short grant,
  // tampered payload, or revoked access.
  assert.throws(()=>other.restore(receipt.address,{...lease,capacity:0}),/capacity/);
  assert.equal(other.stats().activation.stateBytes,0);
  assert.equal(other.stats().history.live,0);
  const payload=JSON.parse(new TextDecoder().decode(store.get(receipt.address)));
  const dataId=payload.edges.flat().find(([slot])=>slot===2)[1][1];
  const corrupt={...lease,get(id){
    const data=store.get(id).slice();
    if(id===dataId)data[0]^=1;
    return data;
  }};
  assert.throws(()=>other.restore(receipt.address,corrupt),/continuation extent/);
  assert.equal(other.stats().activation.stateBytes,0);
  assert.equal(other.stats().history.live,0);
  const restored=other.restore(receipt.address,lease);
  const ingress=other.stats().activation.importedStateBytes;
  assert.ok(other.stats().history.restored>0);
  assert.equal(other.stats().history.snapshots,0);
  assert.ok(ingress>0&&other.stats().activation.stateBytes>0);
  assert.equal(other.stats().products,0);
  assert.deepEqual(other(a,restored.successor),run(a,left.successor));
  assert.deepEqual(other(b,restored.successor),run(b,left.successor));
  assert.equal(other.stats().activation.importedStateBytes,ingress);
  assert.equal(other.stats().activation.residentInputBytes,run.stats().activation.zeroStateBytes);
  const branch=run(b,right.successor);
  run.release(right.successor);
  assert.ok(run(a,branch.successor));
  run.close();
  other.close();
  assert.equal(run.stats().activation.stateBytes,0);
  assert.equal(other.stats().activation.stateBytes,0);
});

test('prefill releases internal states without discarding external cache hits',()=>{
  const sequential=graph(),segmented=graph();
  const prompt=Array.from({length:100},(_,i)=>sample(2,i+1));
  const start=segmented(prompt[0]).successor;
  const size=segmented.stats().activation.stateBytes;
  const rowBytes=segmented.stats().history.live;
  assert.ok(rowBytes>0);
  const expected=prompt.reduce((prior,x)=>sequential(x,prior?.successor),undefined);
  const result=segmented.prefill(prompt);
  assert.equal(result.successor.key,expected.successor.key);
  assert.deepEqual(result.output,expected.output);
  assert.equal(segmented(prompt[0]).successor,start);
  assert.equal(segmented.stats().activation.stateBytes,2*size);
  // A borrowed prefix plus the source and destination of the last step.
  assert.equal(segmented.stats().activation.peakStateBytes,3*size);
  assert.equal(segmented.stats().history.live,2*rowBytes);
  assert.equal(segmented.stats().history.peak,3*rowBytes);
  assert.equal(segmented.stats().history.snapshots,0);
  segmented.release(result.successor);
  assert.throws(()=>segmented.prefill([prompt[1],Float32Array.of(NaN,1)],start),/activation/);
  assert.equal(segmented.stats().activation.stateBytes,size);
  segmented.release(start);
  assert.equal(segmented.stats().activation.stateBytes,0);
  assert.equal(segmented.stats().history.live,0);
  segmented.close();
  sequential.close();
});

test('a routed prefix computes selection provenance without transporting its unused projections',()=>{
  const prompt=Array.from({length:6},(_,i)=>sample(2,i+7));
  const paths=[],seen=[];
  const run=graph(undefined,undefined,name=>paths.push(name));
  const oracle=graph(observations(['selection'],(_,v)=>seen.push([...v])));
  let early;
  function* feed(){
    const input=new Float32Array(prompt[0].length);
    for(const x of prompt){
      input.set(x);
      yield input;
    }
    early=paths.slice();
  }
  const actual=run.prefill(feed()),expected=oracle.prefill(prompt);
  assert.deepEqual(actual,expected);
  assert.equal(seen.length,prompt.length);
  assert.equal(run.stats().prefixPositions,prompt.length-1);
  assert.equal(oracle.stats().prefixPositions,0);
  assert.ok(run.stats().undemanded>0);
  assert.ok(run.stats().products<oracle.stats().products);
  assert.ok(early.includes('ffn_gate_inp.weight'));
  for(const stem of ['gate','up','down']){
    const role='ffn_'+stem+'_exps.weight';
    assert.ok(!early.includes(role));
    assert.ok(paths.includes(role));
  }
  // A discarded frame cannot satisfy a later, explicit demand.
  assert.deepEqual(run(prompt[0]),oracle(prompt[0]));
  const next=sample(2,12);
  assert.deepEqual(run(next,actual.successor),oracle(next,expected.successor));
  run.close();oracle.close();
});

test('interrupted publication releases partial rows and selective observations preserve earlier states',()=>{
  const controller=new AbortController(),observed=[];
  let interrupt=false;
  const run=graph(observations(['history'],(label,x)=>{
    observed.push(label);
    x.fill(NaN);
    if(interrupt)throw Error('observer interrupted');
  }),controller.signal);
  const reference=graph();
  const a=sample(2,1),b=sample(2,2);
  const parent=run(a),expected=reference(a);
  assert.deepEqual(parent,expected);
  const stored=run.stats().history.live;
  interrupt=true;
  assert.throws(()=>run(b,parent.successor),/observer interrupted/);
  assert.equal(run.stats().history.live,stored);
  interrupt=false;
  assert.deepEqual(run(b,parent.successor),reference(b,expected.successor));
  assert.deepEqual(observed,['history','history','history']);
  assert.equal(run.stats().history.snapshots,3*stored);
  controller.abort();
  assert.equal(run.stats().history.live,0);
  assert.equal(run.stats().poolLiveBytes,0);
  assert.throws(()=>run(b,parent.successor),/Inactive/);
  reference.close();
});

test('recurrent transportation is determined by causal demand across the complete graph',()=>{
  const {d,heads,layers,predictions,recurrent}=model.parameters;
  const state=d*d*heads*Float32Array.BYTES_PER_ELEMENT*recurrent.slice(0,layers-predictions).filter(Boolean).length;
  const {stats,steps}=trunk;
  for(const field of ['binding','steps','comparisons','contraction','laws','tokens','native'])
    assert.deepEqual(trunk[field],control[field]);
  assert.notEqual(trunk.wasm,control.wasm);
  assert.notEqual(trunk.activation,control.activation);
  assert.equal(control.stats.readBytes-stats.readBytes,steps.length*state);
  assert.equal(control.stats.writtenBytes-stats.writtenBytes,steps.length*state);
  assert.equal(stats.stateBytes,0);
  assert.equal(stats.peakStateBytes,2*state);
  assert.equal(stats.zeroStateBytes,state);
  assert.equal(stats.residentInputBytes,(steps.length-1)*state);
  assert.equal(stats.importedStateBytes,0);
  for(const r of restart.resumes){
    assert.equal(r.residency.importedStateBytes,state);
    assert.equal(r.residency.residentInputBytes,state);
    assert.equal(r.residency.zeroStateBytes,0);
    assert.equal(r.residency.stateBytes,0);
    assert.equal(r.restored.products,0);
  }
});

test('recurrence costs include both orders and complete activation movement',()=>{
  assert.equal(costs.layers,identity(layers));
  const paths=costs.trials.map(t=>t.path);
  assert.ok(paths.includes('copied')&&paths.includes('resident'));
  assert.deepEqual(paths,paths.slice().reverse());
  for(const {path,micros,stats} of costs.trials){
    assert.equal(micros.length,layers.qwen.steps.length);
    assert.ok(micros.every(t=>Number.isSafeInteger(t)&&t>=0));
    assert.equal(stats.stateBytes,0);
    const io=4*model.parameters.heads*model.parameters.d;
    const state=model.parameters.heads*model.parameters.d**2;
    assert.equal(stats.readBytes+stats.writtenBytes,
      (io+(path==='copied'?2*state:0))*micros.length*Float32Array.BYTES_PER_ELEMENT);
  }
});

test('interleaving independent branches preserves state and expands only demanded hyper intermediates',()=>{
  const a=sample(2,3),b=sample(2,4),c=sample(2,5);
  const intermediate=new Map(),seen=[];
  const ordered=graph((name,x)=>intermediate.set(name,x));
  const observe=names=>graph(observations(names,(name,x)=>seen.push([name,x])),undefined,undefined,moves.qwen);
  const first=ordered(a);
  const probe=observe(['hc_attn.gate']);
  assert.deepEqual(probe(a),first);
  assert.deepEqual(seen,[['hc_attn.gate',intermediate.get('hc_attn.gate')]]);
  assert.equal(ordered.stats().activation.hyper,0);
  assert.equal(probe.stats().activation.hyper,1);
  const fused=observe(['readout','memory']);
  const current=fused(a);
  assert.equal(fused.stats().activation.hyper,2);
  assert.deepEqual(current,first);
  for(const [name,x] of seen.slice(1))assert.deepEqual(x,intermediate.get(name));
  assert.deepEqual(seen.slice(1).map(([name])=>name),['memory','readout']);
  const store=new Map(),scope=new AbortController();
  const lease={scope:'across orders',capacity,signal:scope.signal,authorize:()=>true,
    put:(k,v)=>{if(store.has(k))return false;store.set(k,v);return true;},get:k=>store.get(k)};
  const pin=ordered.retain(first.successor,lease);
  const expected=ordered.prefill([b,c],first.successor);
  ordered.close();
  const resumed=graph(undefined,undefined,undefined,moves.qwen);
  const prior=resumed.restore(pin.address,lease);
  assert.equal(resumed.stats().products+resumed.stats().reads,0);
  assert.deepEqual(prior.output,first.output);
  assert.deepEqual(prior.successor,first.successor);
  assert.equal(prior.equivalent,pin.equivalent);
  assert.deepEqual(resumed.prefill([b,c],prior.successor),expected);
  for(const run of [probe,fused,resumed]){
    run.close();
    assert.equal(run.stats().poolLiveBytes,0);
    assert.equal(run.stats().activation.stateBytes,0);
  }
});
