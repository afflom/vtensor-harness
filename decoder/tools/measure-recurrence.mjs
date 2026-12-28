// Measure equivalent realizations on the same independently checked input
// tensors. Input discovery, guest instantiation and equality checks are
// outside the timer. Placement, execution, movement and release are inside.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {beginFrame,stateView} from '../src/prism/recurrent-state.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import trial from '../prism/nonlinear-layers.json' with {type:'json'};
import operands from '../prism/decoder-operands.json' with {type:'json'};

const root=process.argv[2],guest=readFileSync('dist/nonlinear.wasm');
assert.equal(kappa(guest),trial.activation);
const {d,heads,groups}=operands.qwen.config,words=d*d*heads;
const cases=trial.qwen.steps.map(({activations},p)=>{
  function input(name){
    const row=readFileSync(join(root,p+'.'+name));
    assert.equal(kappa(row),activations[name].kappa);
    return new Float32Array(row.buffer,row.byteOffset,row.length/Float32Array.BYTES_PER_ELEMENT);
  }
  return {args:[input('k.unit'),input('v'),input('decay'),input('beta')],query:input('q.unit'),
    memory:input('memory'),output:input('readout')};
});
const capacity=process.availableMemory();
function measure(resident){
  const k=activationGraph(guest,capacity,nonlinearLaws);
  k.reserve(d*(d+4));
  let frame,prior=null;
  const micros=[];
  for(const {args,query,memory,output} of cases){
    const begin=performance.now();
    const next=resident?beginFrame(k,[words],n=>assert.ok(n<=capacity)):null;
    const value=resident?next.advance(args,prior,query,{d,heads,groups}):
      k.advance(args,prior??new Float32Array(words),query,{d,heads,groups});
    frame?.release();
    prior=value.state;
    frame=next;
    micros.push(Math.round((performance.now()-begin)*1000));
    assert.deepEqual(stateView(prior),memory);
    assert.deepEqual(value.output,output);
  }
  frame?.release();
  const stats=k.stats();
  assert.equal(stats.stateBytes,0);
  return {path:resident?'resident':'copied',micros,stats};
}
// Reverse the sequence to expose order sensitivity.
const trials=[measure(false),measure(true),measure(true),measure(false)];
console.log(JSON.stringify({layers:identity(trial),trials},null,2));
