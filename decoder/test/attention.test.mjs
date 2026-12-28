import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {lowerRow} from '../tools/row-algebra.mjs';
import {rows,rowImplementation} from '../src/prism/rows.mjs';
import {bindIncidence} from '../src/prism/incidence.mjs';
import {encodeHalf} from '../src/prism/half.mjs';
import {visible,traverse,onlineMean,weighted,scores} from '../src/prism/attention.mjs';
import {select,selectPools,top} from '../src/prism/selection.mjs';
import {control} from '../tools/attention-control.mjs';
import report from '../prism/attention-costs.json' with {type:'json'};
import graph from '../prism/semantic-trunk.json' with {type:'json'};
import profile from '../prism/trunk.json' with {type:'json'};

const f=Math.fround;
test('axis incidence derives broadcast, permutation, ordered and wide reductions',()=>{
  const shape=[3,4,2];
  const bind=(name,axes,reduction,sources)=>bindIncidence(name,{axes,reduction},sources,a=>shape[a]);
  const a=Float32Array.of(3,4,5),b=Float32Array.of(-3,2,7,11);
  const outer=bind('mul',[0,1],[],[[0],[1]]);
  assert.equal(outer.compute,rows.indexed_multiply);
  assert.deepEqual(outer.apply([a,b]),Float32Array.from(Array.from(b).flatMap(v=>[...a].map(w=>v*w))));
  const dot=bind('reduceWeighted',[1],[0],[[1,0],[0]]);
  assert.equal(dot.compute,rows.strided_dot);
  const x=Float32Array.from({length:12},(_,i)=>i/7);
  assert.deepEqual(dot.apply([x,a]),b.map((_,i)=>a.reduce((s,v,j)=>f(s+f(v*x[j*b.length+i])),0)));
  const mix=bind('reduceWeighted',[2],[0,1],[[1,2,0],[0,2]]);
  const left=Float32Array.from({length:24},(_,i)=>Math.sin(i));
  const right=Float32Array.from({length:6},(_,i)=>Math.cos(i));
  const result=mix.apply([left,right]);
  for(const h of result.keys()){
    let expected=0;
    for(let j=0;j<4;j++)for(let k=0;k<3;k++)expected=f(expected+f(left[j+4*h+8*k]*right[k+3*h]));
    assert.equal(result[h],expected);
  }
  const cancellation=Float32Array.of(2**30,1,-(2**30));
  assert.equal(bind('sum',[],[0],[[0]]).apply([cancellation])[0],0);
  assert.equal(bind('wideSum',[],[0],[[0]]).apply([cancellation])[0],1);
  assert.equal(rows.weightedAccumulate,rows.sampleWeighted);
  assert.throws(()=>lowerRow(['sum64',['vector',0]]),/Invalid/);
  assert.throws(()=>bind('mul',[1,0],[],[[0,0],[1]]),/Invalid/);
  assert.throws(()=>bind('add',[1],[],[[0],[1]]),/Invalid/);
  assert.throws(()=>mix.apply([left,right.subarray(1)]),/Invalid/);
});

function history(count,window,d,groups,half){
  const capacity=window||count;
  let span=1;
  while(span<capacity)span*=2;
  const leaves=[];
  for(let position=Math.max(0,count-capacity);position<count;position++){
    const vector=fn=>{
      const v=Float32Array.from({length:d*groups},(_,i)=>fn(i+position));
      return half?encodeHalf(v):v;
    };
    leaves[position%capacity]={position,key:vector(Math.sin),value:vector(Math.cos)};
  }
  const build=(i,n)=>n===1?leaves[i]:{left:build(i,n/2),right:build(i+n/2,n/2)};
  return {state:{span,position:count-1,tree:build(0,span)},leaves};
}
const kernels={pivotWeight:x=>f(Math.exp(x))};

test('each selected leaf is consumed once across grouped heads, sparse gaps and non-power-of-two wrap',()=>{
  const d=3,heads=6,groups=2,count=19;
  const q=Float32Array.from({length:d*heads},(_,i)=>Math.sin(i*0.2));
  for(const window of [null,1,5,7,8,11,19]){
    const {state}=history(count,window,d,groups,true);
    const domain=Array.from({length:window??count},(_,i)=>count-(window??count)+i);
    for(const ids of [undefined,Uint32Array.from(domain.filter((_,i)=>i%2===0))]){
      const config={d,heads,groups,window,visible:ids?.length??domain.length};
      const view=which=>visible({inputs:[state,ids],config},which);
      const keys=view('key'),values=view('value'),seen=[];
      traverse(keys,row=>seen.push(row.position));
      assert.deepEqual(seen,[...(ids??domain)]);
      let lease;
      const dot={take:n=>lease=new Float32Array(n),give:x=>{assert.equal(x,lease);lease=undefined;}};
      const inputs=[q,keys,values],length=q.length;
      const expected=control(state,ids,config,q,kernels);
      assert.deepEqual(onlineMean({inputs,length,kernels,dot}),expected);
      assert.equal(lease,undefined);
      const denied={...values,state:{...state}};
      assert.throws(()=>onlineMean({inputs:[q,keys,denied],length,kernels,dot}),/Invalid/);
      if(seen.length>1){
        assert.throws(()=>onlineMean({inputs,length,kernels:{pivotWeight(){throw Error('expired');}},dot}),/expired/);
        assert.equal(lease,undefined);
      }
    }
  }
});

test('binary32 score and value reductions honor the same absolute visibility order',()=>{
  const d=2,heads=4,groups=2,window=5,ids=Uint32Array.of(9,11,13);
  const {state,leaves}=history(14,window,d,groups,false);
  const config={d,heads,groups,window,visible:ids.length};
  const view=which=>visible({inputs:[state,ids],config},which);
  const q=Float32Array.from({length:d*heads},(_,i)=>i-2);
  const actual=scores({inputs:[q,view('key')],length:ids.length*heads});
  const prob=actual.map((_,i)=>Math.sin(i)),mix=weighted(view('value'),prob,new Float32Array(q.length));
  for(let h=0;h<heads;h++){
    const start=Math.floor(h*groups/heads)*d;
    for(const [j,id] of ids.entries())
      assert.equal(actual[h*ids.length+j],rows.attention(d,q,h*d,leaves[id%window].key,start,f(1/Math.sqrt(d))));
    for(let i=0;i<d;i++)assert.equal(mix[h*d+i],ids.reduce((s,id,j)=>
      f(s+f(leaves[id%window].value[start+i]*prob[h*ids.length+j])),0));
  }
  for(const bad of [[9,9,10],[9,12,11],[7,9,10],[9,10,14]])
    assert.throws(()=>traverse({...view('key'),ids:bad},()=>{}),/Invalid/);
});

test('native attention replay covers the entire trajectory and the sparse fixture fills the declared pool domain',()=>{
  assert.equal(report.graph,identity(graph));
  assert.equal(report.rowImplementation,rowImplementation);
  assert.equal(report.traversal,kappa(readFileSync('src/prism/attention.mjs')));
  assert.equal(report.control,kappa(readFileSync('tools/attention-control.mjs')));
  const {layers,predictions,recurrent,compression,attention:{heads,d,top}}=profile.parameters;
  const count=recurrent.slice(0,layers-predictions).filter(r=>!r).length;
  const pools=[...new Set(compression.slice(0,layers-predictions).filter(Boolean))];
  assert.equal(report.native.calls,count*graph.steps.length);
  assert.equal(report.native.selected,count*graph.steps.reduce((s,_,i)=>s+i+1,0));
  assert.equal(report.sparse.calls,pools.length);
  assert.equal(report.sparse.selected,pools.reduce((a,pool)=>a+top+pool-1,0));
  assert.equal(report.scratch,(2*heads+2*d)*Float32Array.BYTES_PER_ELEMENT);
  for(const run of [report.native,report.sparse]){
    const order=run.trials.map(t=>t.strategy);
    assert.ok(order.includes('prior')&&order.includes('shared'));
    assert.deepEqual(order,order.toReversed());
    assert.ok(run.trials.every(t=>Number.isFinite(t.ms)&&t.ms>=0));
  }
});

test('bounded selection is equivalent to a stable full ranking for every admitted winner count',()=>{
  const data=Float32Array.of(-0,2,2,-1,1,0,2,1,-3,0,0.25,-0,1);
  let size=0;
  const dot={
    take(n){assert.equal(size,0);size=n;return new Float32Array(n);},
    give(x){assert.equal(size,x.length);size=0;}
  };
  for(let length=1;length<=data.length;length++){
    const rank=Array.from(data.keys()).sort((a,b)=>data[b]-data[a]||a-b).slice(0,length);
    assert.deepEqual([...top({inputs:[data],length,dot})],rank);
    for(const order of [Array.from(data.keys()),Array.from(data.keys()).reverse()]){
      const output=select(new Uint32Array(length),length,accept=>{
        assert.equal(size,length);
        for(const i of order)accept(i,data[i]);
      },dot);
      assert.deepEqual([...output],rank);
    }
  }
  assert.throws(()=>select(new Uint32Array(1),1,emit=>emit(0,NaN),dot),/Invalid/);
  assert.equal(size,0);
});

test('the pooled selector prices only winners, preserves score ties and appends the unranked tail',()=>{
  const {attention:{top,idx,idxHeads},compression}=profile.parameters;
  for(const pool of new Set(compression.filter(Boolean))){
    const k=top/pool;
    const q=new Float32Array(idx*idxHeads).fill(1),scores=[];
    let done=null,granted=false;
    const dot={take(n){assert.equal(n,k);granted=true;return new Float32Array(n);},
      give(x){assert.equal(granted,true);granted=false;}};
    for(let ordinal=0;ordinal<k*2;ordinal++){
      const row=Float32Array.from({length:idx},(_,i)=>f(Math.sin(i+ordinal%pool)));
      done={ordinal,row,previous:done};
      let score=0;
      for(let h=0;h<idxHeads;h++){
        let sum=0;
        for(let i=0;i<idx;i++)sum=f(sum+f(q[h*idx+i]*row[i]));
        score=f(score+f(f(1/Math.sqrt(idx))*Math.max(0,sum)));
      }
      scores.push(score);
    }
    const expected=Array.from(scores.keys()).sort((a,b)=>scores[b]-scores[a]||a-b)
      .slice(0,k).sort((a,b)=>a-b).flatMap(i=>Array.from({length:pool},(_,j)=>i*pool+j));
    for(let tail=0;tail<pool;tail++){
      const actual=selectPools({inputs:[q,{done}],dot,length:top+tail,position:scores.length*pool+tail-1,
        config:{pool,top,idx,idxHeads}});
      assert.equal(granted,false);
      assert.deepEqual([...actual],expected.concat(Array.from({length:tail},(_,j)=>scores.length*pool+j)));
    }
  }
});
