// Replay independent native boundaries, followed by a separate sparse
// traversal stress case using repeated rows. Neither run generates text.
import {readFileSync,openSync,readSync,closeSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {visible,onlineMean} from '../src/prism/attention.mjs';
import {encodeHalf} from '../src/prism/half.mjs';
import {rowImplementation} from '../src/prism/rows.mjs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {contractRows,encodedArithmetic} from '../src/prism/transition.mjs';
import {control} from './attention-control.mjs';
import profile from '../prism/trunk.json' with {type:'json'};
import observed from '../prism/semantic-trunk.json' with {type:'json'};

const [dir]=process.argv.slice(2),byId=new Map();
const module=readFileSync('dist/direct-graph.wasm'),activation=readFileSync('dist/nonlinear.wasm');
assert.equal(kappa(module),observed.wasm);
assert.equal(kappa(activation),observed.activation);
const capacity=process.availableMemory();
const kernels=activationGraph(activation,capacity,nonlinearLaws);
const dot=contractRows(new WebAssembly.Instance(new WebAssembly.Module(module)).exports,capacity,encodedArithmetic);
const {parameters:p}=profile,{d,groups,heads,top}=p.attention;
for(const line of readFileSync(join(dir,'operations.txt'),'utf8').trim().split('\n')){
  const match=/^(\d+) (\d+) (\w+) "(\w+)-(\d+)" (\d+)/.exec(line);
  if(!match)continue;
  const [,position,at,,label,layer,words]=match;
  const key=[position,layer,label].join();
  assert.ok(!byId.has(key));
  byId.set(key,{at:Number(at),words:Number(words)});
}
function tree(sequence){
  const position=sequence.length-1;
  let span=1;
  while(span<=position)span*=2;
  function build(at,n){
    if(at>position)return;
    if(n===1)return {position:at,...sequence[at]};
    return {left:build(at,n/2),right:build(at+n/2,n/2)};
  }
  return {tree:build(0,span),position,span};
}
const file=openSync(join(dir,'values.bin'),'r');
const sequences=new Map(),native=[];
try{
  for(const frame of observed.comparisons){
    const samples=[];
    for(let layer=0;layer<p.layers-p.predictions;layer++){
      function read(label){
        const key=[frame.position,layer,label].join();
        const {at,words}=byId.get(key);
        byId.delete(key);
        const raw=Buffer.alloc(words*Float32Array.BYTES_PER_ELEMENT);
        assert.equal(readSync(file,raw,0,raw.length,at),raw.length);
        samples.push([layer,label,words,kappa(raw)]);
        return new Float32Array(raw.buffer,raw.byteOffset,words);
      }
      read('hc_combine');read('l_last');
      if(p.recurrent[layer]){read('new_state');continue;}
      const q=read('Qcur'),key=encodeHalf(read('Kcur')),value=encodeHalf(read('Vcur')),expected=read('attn_pregate');
      if(p.compression[layer])read('indexer_q');
      if(!sequences.has(layer))sequences.set(layer,[]);
      const history=sequences.get(layer);
      history.push({key,value});
      const ids=p.compression[layer]?Uint32Array.from(history.keys()):undefined;
      // The short native trajectory never reaches a pruning decision.
      if(ids)assert.ok(ids.length<=top);
      native.push({q,expected,state:tree(history),ids,config:{d,heads,groups,visible:history.length}});
    }
    assert.equal(identity(samples),frame.root);
  }
  assert.equal(byId.size,0);
}finally{closeSync(file);}

function compare(cases){
  let selected=0;
  const fixtures=cases.map(({q,state,ids,config,expected})=>{
    const relation={inputs:[state,ids],config};
    const inputs=[q,visible(relation,'key'),visible(relation,'value')];
    selected+=config.visible;
    return {expected,prior:()=>control(state,ids,config,q,kernels),
      shared:()=>onlineMean({inputs,length:q.length,kernels,dot})};
  });
  const trials=[];
  let digests;
  const order=['prior','shared'];
  for(const strategy of [...order,...order.toReversed()]){
    const values=[];
    let ms=0;
    for(const fixture of fixtures){
      const start=performance.now();
      const y=fixture[strategy]();
      ms+=performance.now()-start;
      if(fixture.expected)assert.deepEqual(y,fixture.expected);
      values.push(kappa(new Uint8Array(y.buffer,y.byteOffset,y.byteLength)));
    }
    if(digests)assert.deepEqual(values,digests);
    else digests=values;
    trials.push({strategy,ms});
  }
  return {calls:cases.length,selected,digest:identity(digests),trials};
}

const sparse=[];
for(const pool of new Set(p.compression.slice(0,p.layers-p.predictions).filter(Boolean))){
  assert.equal(top%pool,0);
  const layer=p.compression.indexOf(pool),samples=sequences.get(layer);
  // Alternate retained and omitted completed pools. Include the unfinished
  // tail. This describes an index relation, not a prediction of routing.
  const count=2*top+pool-1;
  const ids=Uint32Array.from({length:top+pool-1},(_,i)=>i<top?
    Math.floor(i/pool)*pool*2+i%pool:2*top+i-top);
  const state=tree(Array.from({length:count},(_,i)=>samples[i%samples.length]));
  const q=native.find(x=>x.ids).q;
  sparse.push({state,q,ids,config:{d,heads,groups,visible:ids.length}});
}
const result={control:kappa(readFileSync('tools/attention-control.mjs')),graph:identity(observed),rowImplementation,
  traversal:kappa(readFileSync('src/prism/attention.mjs')),native:compare(native),sparse:compare(sparse),
  scratch:dot.stats().poolPeakBytes};
dot.close();
assert.equal(dot.stats().poolLiveBytes,0);
console.log(JSON.stringify(result,null,2));
