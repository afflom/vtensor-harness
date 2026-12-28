import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historyProvider,historyView,sequence} from '../src/prism/history.mjs';
import {residency} from '../src/prism/residency.mjs';
import {rows,rowImplementation} from '../src/prism/rows.mjs';
import {identity} from '../src/prism/intent.mjs';
import {lowerRow} from '../tools/row-algebra.mjs';
import {laws} from '../tools/derive-rows.mjs';
import {leastNormal} from '../src/prism/half.mjs';
import layers from '../prism/nonlinear-layers.json' with {type:'json'};
import model from '../prism/trunk.json' with {type:'json'};
import text from '../prism/semantic-trunk.json' with {type:'json'};
import flat from '../prism/history-control.json' with {type:'json'};
import restart from '../prism/semantic-restart.json' with {type:'json'};
import bench from '../prism/history-costs.json' with {type:'json'};

const f=Math.fround,word=Float32Array.BYTES_PER_ELEMENT;
test('a free axis can move inside a binary32 fold without moving any of its terms',()=>{
  const [,term]=laws.causalDot;
  assert.notEqual(lowerRow(term).definition,lowerRow(laws.causalDot).definition);
  for(const bad of [['mapRows'],
    ['round',['add',['vector',0],['halfVector',0]]],
    ['round',['mul',['rowVector',0],['gatherVector',0]]],['mapRows',['sum64',['rowVector',0]]],
    ['mapRows',['sum32',['indexedVector',0]]],['mapRows',['sum32',['gatherVector',0]]],
    ['mapRows',['round',['sum64',['rowVector',0]]]]])
    assert.throws(()=>lowerRow(bad),/Invalid/);
  const a=Float32Array.of(0,2**30,-0,0),b=Float32Array.of(0,1,1,0);
  const taps=[a,b,null,a.map(x=>-x)],w=Float32Array.of(9,1,1,1,1,1,-1,-1,1);
  const out=new Float32Array(4).fill(-2);
  rows.causalDot(taps.length,taps,1,w,1,2,out,1);
  assert.deepEqual(out,Float32Array.of(-2,0,-1,-2));
});

test('changing dilation, depth and channels keeps causal views exact past the oldest retained tap',()=>{
  for(const [kernel,stride,channels] of [[1,1,1],[2,4,3],[3,2,5],[4,3,7]]){
    const words=(kernel-1)*stride*channels;
    const plan=sequence({channels,kernel,stride,words});
    const pool=residency((words+channels)*word),provider=historyProvider(pool);
    let owner,prior=null,flat=new Float32Array(words);
    const w=Float32Array.from({length:channels*kernel},(_,i)=>Math.sin(i+1));
    for(let i=0;i<2*plan.depth+kernel;i++){
      const next=provider.frame();
      const x=Float32Array.from({length:channels},(_,c)=>Math.cos(c-i));
      const expected=new Float32Array(channels);
      for(let c=0;c<channels;c++)for(let j=0;j<kernel;j++){
        const v=j===kernel-1?x[c]:flat[j*stride*channels+c];
        expected[c]=f(expected[c]+f(v*w[c*kernel+j]));
      }
      assert.deepEqual(next.project(plan,prior,x,w),expected);
      const state=next.advance(plan,prior,x);
      if(words){flat.copyWithin(0,channels);flat.set(x,words-channels);}
      x.fill(NaN);
      owner?.release();
      owner=next;prior=state;
      assert.deepEqual(historyView(state),flat);
      assert.ok(provider.stats().live<=words*word);
    }
    owner.release();
    assert.equal(provider.stats().live,0);
    assert.equal(pool.stats().poolLiveBytes,0);
  }
});

test('siblings share only surviving rows, account once, reject pressure and recover the grant',()=>{
  const plan=sequence({kernel:3,channels:1,stride:1,words:2});
  const pool=residency(3*word),provider=historyProvider(pool);
  const parent=provider.frame(),left=provider.frame(),right=provider.frame();
  const a=parent.advance(plan,null,Float32Array.of(-0));
  const b=left.advance(plan,a,Float32Array.of(2));
  const c=right.advance(plan,a,Float32Array.of(3));
  parent.release();
  assert.equal(provider.stats().live,3*word);
  const copy=historyView(b);
  assert.deepEqual(copy,Float32Array.of(-0,2));
  copy.fill(1);
  assert.deepEqual(historyView(c),Float32Array.of(-0,3));
  const extra=provider.frame();
  assert.throws(()=>extra.advance(plan,b,Float32Array.of(4)),/Insufficient/);
  extra.release();
  left.release();
  assert.equal(provider.stats().live,2*word);
  const next=provider.frame(),d=next.advance(plan,c,Float32Array.of(4));
  right.release();
  assert.deepEqual(historyView(d),Float32Array.of(3,4));
  next.release();
  assert.equal(provider.stats().live,0);
  const renewed=provider.frame();
  const reloaded=renewed.restore(plan,Float32Array.of(0,-0));
  assert.equal(provider.stats().live,word);
  assert.deepEqual(historyView(reloaded),Float32Array.of(0,-0));
  assert.throws(()=>renewed.restore(plan,new Uint32Array(2)),/Invalid/);
  assert.throws(()=>sequence({...plan,words:3}),/Invalid/);
  renewed.release();
  assert.equal(pool.stats().poolLiveBytes,0);
});

test('the selected probability domain determines rounding and the denominator floor',()=>{
  const x=Float32Array.of(1,2**-24,2**-24,2**-24);
  const ids=Uint32Array.of(0,3,1,2);
  const selected=Float32Array.from(ids,i=>x[i]);
  const sum=selected.reduce((a,b)=>f(a+b),0),wide=f(selected.reduce((a,b)=>a+b,0));
  assert.notEqual(sum,wide);
  const out=new Float32Array(ids.length);
  assert.deepEqual(rows.route(ids.length,x,0,ids,out,0),selected.map(v=>v/sum));
  assert.deepEqual(rows.wideRoute(ids.length,x,0,ids,leastNormal,out,0),selected.map(v=>v/wide));
  x.fill(0);
  assert.deepEqual(rows.wideRoute(ids.length,x,0,ids,leastNormal,out,0),x);
  const signed=Float32Array.of(-9,-0,0,4);
  assert.deepEqual(rows.signedRoot(signed.length,signed,0,1,1,out,0),Float32Array.of(-3,-0,0,2));
  assert.deepEqual(rows.tanh(signed.length,signed,0,out,0),signed.map(Math.tanh));
});

test('native layer observations and the complete graph account for every causal history row',()=>{
  assert.equal(bench.rowImplementation,rowImplementation);
  assert.equal(bench.layers,identity(layers));
  const paths=bench.trials.map(t=>t.path);
  assert.deepEqual(paths,paths.toReversed());
  assert.deepEqual(new Set(paths),new Set(['flat','rows']));
  for(const t of bench.trials){
    assert.equal(t.micros.length,layers.qwen.steps.length);
    assert.equal(t.written,t.micros.length*word*(t.path==='flat'?bench.relation.words:bench.relation.channels));
    if(t.stats)assert.equal(t.stats.live,0);
  }
  const p=model.parameters,n=p.recurrent.slice(0,p.layers-p.predictions).filter(Boolean).length;
  const groups=[
    [n,p.inner+2*p.groups*p.d,p.kernel-1],
    [p.embedding.layers.length,p.h*p.streams,(p.embedding.kernel-1)*p.embedding.ngram]
  ];
  const size=groups.reduce((a,[n,width,depth])=>a+n*width*depth*word,0);
  const added=groups.reduce((a,[n,width,depth])=>a+(depth?n*width*word:0),0);
  const count=text.steps.length;
  const h=text.history;
  assert.equal(h.live+h.snapshots+h.restored,0);
  assert.equal(h.created,added*count);
  assert.equal(h.created+h.reused+h.implicit,size*count);
  assert.ok(h.peak<=size+added);
  const runs=[restart.before,...restart.resumes];
  const reference=[flat.before,...flat.resumes];
  assert.equal(runs.length,reference.length);
  for(const [i,r] of runs.entries()){
    const expected=reference[i];
    assert.deepEqual(r.steps,expected.steps);
    if(i)assert.equal(r.restored.equivalent,expected.restored.equivalent);
    if(i+1<runs.length)assert.equal(r.retained.equivalent,expected.retained.equivalent);
    assert.equal(r.history.live,0);
    assert.equal(r.history.restored,i?size:0);
    assert.equal(r.history.snapshots,i<runs.length-1?size:0);
    assert.equal(r.history.created,r.steps.length*added);
  }
});
