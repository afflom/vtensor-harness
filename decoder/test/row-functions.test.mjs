import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {expressions,rowContracts} from '../src/prism/row-functions.mjs';
import {deriveRows,layouts,lowerRow} from '../tools/derive-row-functions.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import control from '../prism/packing-layers.json' with {type:'json'};
import text from '../prism/packing-trunk.json' with {type:'json'};
import layers from '../prism/equations-layers.json' with {type:'json'};
import trunk from '../prism/equations-trunk.json' with {type:'json'};
import metrics from '../prism/row-costs.json' with {type:'json'};
import reference from '../prism/nonlinear-layers.json' with {type:'json'};

const guest=name=>readFileSync('dist/'+name+'.wasm');
const previous=guest('nonlinear'),candidate=guest('equations');
test('fold order, narrowing and an exclusive final read govern in-place materialization',()=>{
  const {source,plan,contracts}=deriveRows();
  assert.equal(identity(source),metrics.source);
  assert.deepEqual(contracts,metrics.contracts);
  assert.equal(contracts.rms,nonlinearLaws.rms);
  assert.equal(contracts.sigmoid,nonlinearLaws.sigmoid);
  assert.deepEqual(plan.softmax.folds,['max32','sum64']);
  assert.deepEqual(plan.rms.folds,['sum64']);
  assert.deepEqual(plan.hyper.folds,['sum32']);
  assert.equal(plan.softmax.retained,true);
  assert.equal(plan.rms.retained,false);
  assert.equal(plan.softmax.source.match(/masked_weight\(/g).length,1);
  const needed=['mul32',expressions.softmax,'x'];
  assert.equal(lowerRow(needed,layouts.softmax).retained,false);
  assert.throws(()=>rowContracts({...expressions,softmax:needed}),/Unbound/);
  assert.throws(()=>rowContracts({...expressions,rms:expressions.sigmoid}),/Unbound/);
  for(const expression of [['sum32','x'],['sum64',1],['cast64','x'],['mul32','x','unknown'],
    ['mul32','x',['sum64','x']],['Verdant.NaturalExponential.evaluate/f32','other','x']])
    assert.throws(()=>lowerRow(expression,layouts.sigmoid),/Invalid/);
});

test('both implementations agree on all finite BF16 sigmoid inputs and mask-sensitive softmax rows',()=>{
  const kernels=[previous,candidate].map(bytes=>activationGraph(bytes,process.availableMemory(),nonlinearLaws));
  const words=Uint32Array.from({length:2**(Uint16Array.BYTES_PER_ELEMENT*8)},(_,i)=>i<<16);
  const x=new Float32Array(words.buffer).filter(Number.isFinite);
  const compare=(op,...args)=>{
    const [a,b]=kernels.map(api=>api[op](...args));
    assert.deepEqual(new Uint32Array(a.buffer),new Uint32Array(b.buffer));
  };
  compare('sigmoid',x);
  const largest=new Float32Array(Uint32Array.of(0x7f7fffff).buffer)[0];
  const tiny=new Float32Array(Uint32Array.of(1).buffer)[0];
  for(const values of [[-0],[1,1,1],[0,-0,tiny,-tiny],[-Infinity,0,-Infinity],
    [-largest,largest],[0,-100,-90,-10,-1,-tiny],[largest,largest,0,largest]]){
    compare('softmax',Float32Array.from([...values,...values.toReversed()]),values.length);
  }
  const api=new WebAssembly.Instance(new WebAssembly.Module(candidate)).exports;
  for(const value of [Infinity,-Infinity,NaN]){
    new Float32Array(api.memory.buffer,api.__heap_base.value,1)[0]=value;
    assert.equal(api.softmax(1,1),0);
  }
});

test('actual layer inputs and the complete text trajectory agree with native observations',()=>{
  assert.equal(kappa(candidate),layers.activation);
  assert.equal(kappa(previous),control.activation);
  assert.notEqual(layers.activation,control.activation);
  assert.equal(layers.activation,trunk.activation);
  assert.deepEqual({...layers,activation:control.activation},control);
  assert.deepEqual({...trunk,activation:text.activation},text);
  assert.equal(metrics.reference,identity(reference));
  const expected=new Set();
  for(const name of ['muse','qwen']){
    const outputs=name==='muse'?['q.rms','k.rms','attn.sigmoid','probabilities']:
      ['beta','z.sigmoid','probabilities','hc_attn.mixed','hc_ffn.mixed'];
    for(const i of reference[name].steps.keys())for(const result of outputs)
      expected.add(JSON.stringify([name,i,result]));
  }
  for(const {name,position,result,words,expected:digest,operands} of metrics.records){
    assert.ok(expected.delete(JSON.stringify([name,position,result])));
    const {activations}=reference[name].steps[position];
    assert.deepEqual(activations[result],{words,kappa:digest});
    for(const source of operands)assert.ok(activations[source].words>0);
  }
  assert.equal(expected.size,0);
  assert.deepEqual(metrics.measurements.map(m=>m.activation),
    [control.activation,layers.activation,layers.activation,control.activation]);
  for(const {stats,micros} of metrics.measurements){
    assert.deepEqual(stats,metrics.measurements[0].stats);
    for(const op of new Set(metrics.records.map(r=>r.op)))assert.ok(micros[op]>0);
  }
});
