import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extentFor,attentionPlan} from '../src/prism/representation.mjs';
import {scores,weighted,visible} from '../src/prism/attention.mjs';
import {normalized,counters} from '../src/prism/ordered-attention.mjs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {beginFrame,stateView} from '../src/prism/recurrent-state.mjs';
import {rows} from '../src/prism/rows.mjs';
import {split,source} from '../tools/derive-normalization.mjs';
import {expressions} from '../src/prism/row-functions.mjs';
import {laws} from '../tools/derive-rows.mjs';
import report from '../prism/relations.json' with {type:'json'};
import fixture from '../prism/decoder-operands.json' with {type:'json'};

const guest=readFileSync('dist/planes.wasm');
const open=()=>activationGraph(guest,process.availableMemory(),nonlinearLaws);
test('streamed reductions are derived from the two admitted normalization equations',()=>{
  assert.equal(source(),readFileSync('src/prism/normalization.mjs','utf8'));
  const wrong=structuredClone(expressions.softmax);
  wrong[2][1][1][0]='sum32';
  assert.throws(()=>split(wrong),/Unsupported/);
  const divide=structuredClone(laws.probabilities);
  divide[1][0]='mul';
  assert.throws(()=>split(divide),/Unsupported/);
});

function input(positions,window,select){
  const d=5,heads=6,groups=2;
  const n=window??positions;
  let span=1;
  while(span<n)span*=2;
  const vector=(len,phase)=>Float32Array.from({length:len},(_,j)=>Math.sin(phase+j*3));
  const leaves=[];
  for(let i=positions-n;i<positions;i++)leaves[i%n]={position:i,
    key:vector(d*groups,i),value:vector(d*groups,-i)};
  const build=(at,n)=>n===1?leaves[at]:{left:build(at,n/2),right:build(at+n/2,n/2)};
  const state={tree:build(0,span),position:positions-1,span};
  const ids=select?Uint32Array.from(Array.from({length:n},(_,j)=>positions-n+j).filter(select)):undefined;
  const config={heads,groups,d,visible:ids?.length??n,window};
  const view=which=>visible({inputs:[state,ids],config},which);
  return [vector(heads*d,0),view('key'),view('value')];
}
function expanded([q,keys,values],provider){
  const {heads,count}=keys;
  const logits=scores({inputs:[q,keys],length:heads*count});
  const probabilities=new Float32Array(logits.length);
  if(provider)provider.softmax(logits,count,probabilities);
  else for(let j=0;j<logits.length;j+=count)rows.probabilities(count,logits,j,probabilities,j);
  return weighted(values,probabilities,new Float32Array(q.length));
}

test('every scratch size preserves exact scores through wraparound, sparse selection and grouping',()=>{
  const reference=open();
  for(const inputs of [input(1),input(19,7),input(25,11,i=>i%3!==1),input(13,null,i=>i%4===0)]){
    const [q,{heads,count}]=inputs;
    const total=heads*count;
    const plain=expanded(inputs),wide=expanded(inputs,reference);
    for(let size=0;size<=total+1;size++){
      const stats=counters(),work=new Float32Array(size).fill(NaN);
      const y=new Float32Array(q.length).fill(NaN);
      assert.deepEqual(normalized(inputs,y,work,(n,width)=>{
        assert.ok(n<=size);
        for(let j=0;j<n;j+=width)rows.probabilities(width,work,j,work,j);
      },undefined,stats),plain);
      const provider=open(),trace=counters();
      if(size)provider.reserve(size);
      const resident=provider.stats().resident;
      assert.deepEqual(provider.attention(inputs,y.fill(NaN),trace),wide);
      assert.deepEqual(trace,stats);
      assert.equal(resident,provider.stats().resident);
      const {words,batch}=attentionPlan(inputs[1],size);
      assert.equal(stats.peakBorrowedBytes,words*Float32Array.BYTES_PER_ELEMENT);
      if(batch){
        const passes=Math.ceil(heads/Math.floor(size/count));
        assert.equal(stats.visits,2*count*passes);
        assert.equal(Math.ceil(heads/batch),passes);
        assert.ok(Math.ceil(heads/(batch-1))>passes);
      }
      assert.equal(stats.scoreProducts,total+2*heads*Math.max(0,count-size));
      assert.equal(stats.intermediateBytesAvoided,total*2*Float32Array.BYTES_PER_ELEMENT);
    }
  }
});

test('work borrowed from the activation guest cannot overwrite a live recurrent extent',()=>{
  const provider=open(),inputs=input(31),trace=counters();
  const d=2,heads=2,groups=1,n=d*d*heads;
  provider.reserve(d*d+4*d);
  const frame=beginFrame(provider,[n],()=>{});
  const a=Float32Array.of(1,2);
  const {state}=frame.advance([a,Float32Array.of(1,2,3,4),a,a],null,a,{heads,groups,d});
  const prior=stateView(state).slice();
  const output=new Float32Array(inputs[0].length);
  assert.deepEqual(provider.attention(inputs,output,trace),expanded(inputs,open()));
  assert.equal(trace.foldedHeads,inputs[1].heads);
  assert.deepEqual(stateView(state),prior);
  frame.release();
  assert.throws(()=>provider.attention([inputs[0],inputs[1],input(31)[2]],output,trace),/Invalid/);
  inputs[0][0]=Infinity;
  assert.throws(()=>provider.attention(inputs,output,trace),/Invalid/);
});

test('the full Muse layer selects the joined schedule when intermediates are private',()=>{
  const {heads}=fixture.muse.config;
  for(const [i,s] of report.muse.states.entries()){
    const n=i+1;
    assert.equal(s.attention.calls,n);
    assert.equal(s.attention.heads,n*heads);
    assert.equal(s.attention.scoreProducts,heads*n*(n+1)/2);
    assert.equal(s.attention.foldedHeads,0);
    assert.equal(s.attention.sharedOutputBytes,n*heads*fixture.muse.config.d*Float32Array.BYTES_PER_ELEMENT);
    assert.equal(s.attention.intermediateBytesAvoided,2*s.attention.probabilities*Float32Array.BYTES_PER_ELEMENT);
  }
});

test('the wrapped window replay reports physical lifetimes independently of arithmetic',()=>{
  const record=report.muse.window;
  const {heads,d,groups,window}=fixture.muse.config;
  for(const [key,value] of Object.entries({heads,d,groups,window}))assert.equal(record[key],value);
  assert.equal(record.rows,report.muse.steps.length);
  assert.equal(record.materialized,2*heads*window*Float32Array.BYTES_PER_ELEMENT);
  assert.match(record.result,/^blake3:[a-f0-9]{64}$/);
  for(const name of ['reserved','streamed']){
    const {attributes}=record.spans.find(s=>s.name==='prism.attention.'+name);
    const metrics=record[name];
    assert.equal(attributes['vtensor.outcome'],'ok');
    for(const [key,value] of Object.entries(metrics))assert.equal(attributes['prism.attention.'+key],value);
    assert.equal(metrics.intermediateBytesAvoided,record.materialized);
    assert.equal(metrics.probabilities,heads*window);
  }
  assert.ok(record.reserved.peakBorrowedBytes>0&&record.reserved.peakBorrowedBytes<record.materialized);
  const rounds=record.reserved.visits/(2*window);
  assert.equal(record.reserved.peakBorrowedBytes,Math.ceil(heads/rounds)*window*Float32Array.BYTES_PER_ELEMENT);
  assert.equal(record.reserved.sharedOutputBytes,d*heads*Float32Array.BYTES_PER_ELEMENT);
  assert.equal(record.streamed.sharedOutputBytes,0);
  assert.equal(record.reserved.scoreProducts,heads*window);
  assert.equal(record.streamed.peakBorrowedBytes,0);
  assert.equal(record.streamed.scoreProducts,3*heads*window);
  assert.equal(record.streamed.visits,3*heads*window);
});

test('a live guest output survives disjoint scratch and blocks an overlapping call until release',()=>{
  const inputs=input(19),[q,keys]=inputs;
  const provider=open(),trace=counters();
  const width=keys.heads*keys.count;
  provider.reserve(width+q.length);
  assert.equal(provider.lend(keys,q.length,width+1),undefined);
  const lease=provider.lend(keys,q.length,width);
  assert.ok(lease);
  assert.equal(provider.lend(keys,q.length,0),undefined);
  assert.deepEqual(provider.attention(inputs,lease.data,trace),expanded(inputs,open()));
  const saved=lease.data.slice();
  provider.sigmoid(new Float32Array(width));
  assert.throws(()=>provider.sigmoid(new Float32Array(width+1)),/Invalid/);
  assert.deepEqual(lease.data,saved);
  lease.release();
  assert.throws(()=>lease.release(),/Invalid/);
  provider.sigmoid(new Float32Array(width+1));
});

test('the smallest span at a given dispatch count covers the entire demand',()=>{
  for(let n=1;n<=128;n++)for(let grant=1;grant<=n+1;grant++){
    const span=extentFor(n,grant),calls=Math.ceil(n/grant);
    assert.ok(span<=grant&&span*calls>=n&&(span-1)*calls<n);
  }
});
