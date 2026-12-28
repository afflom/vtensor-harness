// Compare the causal row relation with a flat shift on identical verified
// native inputs. Diagnostic materialization and equality checks are untimed.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {historyProvider,historyView,sequence} from '../src/prism/history.mjs';
import {residency} from '../src/prism/residency.mjs';
import {rowImplementation} from '../src/prism/rows.mjs';
import operands from '../prism/decoder-operands.json' with {type:'json'};
import layers from '../prism/nonlinear-layers.json' with {type:'json'};

const folder=process.argv[2],weight=operands.qwen.weights.find(w=>w.role==='ssm_conv1d.weight');
const raw=readFileSync(join(folder,weight.role));
assert.equal(createHash('sha256').update(raw).digest('hex'),weight.sha256);
assert.equal(weight.format,0);
const data=b=>new Float32Array(Uint8Array.from(b).buffer);
const w=data(raw);
const [kernel,channels]=weight.shape;
const observations=layers.qwen.steps.map(({activations},i)=>{
  const load=name=>{
    const bytes=readFileSync(join(folder,'reference',i+'.'+name));
    assert.equal(kappa(bytes),activations[name].kappa);
    return data(bytes);
  };
  return {x:load('qkv'),expected:load('conv'),history:load('history')};
});
const words=observations[0].history.length;
const relation=sequence({kernel,channels,words,stride:words/((kernel-1)*channels)});
function flat(x,previous){
  const prior=previous??new Float32Array(words);
  const result=new Float32Array(channels),state=new Float32Array(words);
  for(let c=0;c<channels;c++){
    let total=0;
    for(let k=0;k<kernel;k++){
      const sample=k===kernel-1?x[c]:prior[k*relation.stride*channels+c];
      total=Math.fround(total+Math.fround(w[c*kernel+k]*sample));
    }
    result[c]=total;
  }
  state.set(prior.subarray(channels));state.set(x,words-channels);
  return {state,result};
}
function measure(shared){
  const heap=residency(process.availableMemory()),provider=historyProvider(heap);
  const micros=[];
  let previous=null,owner,bytes=0;
  for(const {x,expected,history} of observations){
    const start=performance.now();
    const frame=shared?provider.frame():null;
    const {state,result}=shared?
      {result:frame.project(relation,previous,x,w),state:frame.advance(relation,previous,x)}:
      flat(x,previous);
    owner?.release();
    micros.push(Math.round((performance.now()-start)*1000));
    assert.deepEqual(result,expected);
    assert.deepEqual(shared?historyView(state):state,history);
    bytes+=history.byteLength;
    previous=state;
    owner=frame;
  }
  owner?.release();
  assert.equal(heap.stats().poolLiveBytes,0);
  const stats=provider.stats();
  if(shared)assert.equal(stats.created+stats.reused+stats.implicit,bytes);
  return {path:shared?'rows':'flat',micros,written:shared?stats.created:bytes,
    ...(shared?{stats}:{})};
}
const trials=[false,true,true,false].map(measure);
console.log(JSON.stringify({layers:identity(layers),rowImplementation,relation,trials},null,2));
