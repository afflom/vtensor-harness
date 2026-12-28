import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {contractRows,bindTransition,compose,observations} from '../src/prism/transition.mjs';
import {poolDomain,selectPools} from '../src/prism/selection.mjs';
import {qwenAttentionDecoder} from '../src/prism/decoders.mjs';
import profile from '../prism/trunk.json' with {type:'json'};

const wasm=new WebAssembly.Module(readFileSync('dist/decoder.wasm'));
function fixture(budgets,observer){
  const reads=[];
  const graph=compose(budgets.map(([pool,top],layer)=>{
    const base=qwenAttentionDecoder(true);
    const d={...base,axes:base.axes.map(a=>a==='visible'?'rowsInUse':a)};
    const config={initial:[null,null,null],h:2,streams:1,wide:2,lo:1,joined:2,mean:1,
      d:2,groups:1,heads:2,inner:4,key:2,qgate:8,ff:2,shared:2,expert:2,slot:1,
      idx:2,idxHeads:2,idxQ:4,rotary:2,theta:10000,epsilon:1e-6,pool,top};
    const weights=new Map(d.program.ports.map((p,k)=>{
      const shape=p.axes.map(i=>config[d.axes[d.program.axisOrder[i]]]);
      const values=Float32Array.from({length:shape.reduce((n,x)=>n*x,1)},(_,i)=>
        Math.sin(i+k+1+layer)/2);
      return [p.role,{shape,bytes:values.byteLength,format:0,address:identity({shape,values:[...values]}),
        read(at,n){reads.push([layer,p.role]);return new Uint8Array(values.buffer,at,n);}}];
    }));
    return bindTransition(d,config,weights);
  }));
  const engine=new WebAssembly.Instance(wasm).exports;
  const dot=contractRows(engine,engine.memory.buffer.byteLength);
  return {reads,run:graph.probe(dot,observer)};
}

test('query demand follows each indexed relation across prefix, branching and filtered observations',()=>{
  const budgets=[[2,4],[3,6]];
  const ref=fixture(budgets,()=>{}),actual=fixture(budgets);
  const inputs=Array.from({length:13},(_,i)=>Float32Array.of(Math.cos(i),Math.sin(i)));
  const seen=[],watch=fixture(budgets,observations(['index.rotary'],(label,row)=>seen.push(row)));
  const prefix=fixture(budgets);
  try{
    let x,y,skipped=0;
    const branches=[];
    for(const [position,input] of inputs.entries()){
      x=ref.run(input,x?.successor);
      y=actual.run(input,y?.successor);
      assert.deepEqual(y,x);
      branches.push([x.successor,y.successor]);
      for(const [j,[pool,top]] of budgets.entries()){
        const ranked=Math.floor((position+1)/pool)>top/pool;
        skipped+=Number(!ranked);
        const fetched=role=>actual.reads.some(([i,name])=>i===j&&name===role);
        assert.equal(fetched('indexer.q_proj.weight'),ranked);
        assert.equal(fetched('indexer.q_norm.weight'),ranked);
        assert.ok(fetched('indexer.k_proj.weight'));
      }
      assert.equal(actual.run.stats().elidedProducts,skipped);
      assert.equal(ref.run.stats().products,actual.run.stats().products+skipped);
    }
    assert.deepEqual(prefix.run.prefill(inputs),x);
    assert.deepEqual(watch.run(inputs[0]),ref.run(inputs[0]));
    assert.equal(seen.length,budgets.length);
    assert.equal(watch.run.stats().elidedProducts,0);
    for(const [a,b] of branches.reverse()){
      const another=Float32Array.of(-1,1);
      assert.deepEqual(actual.run(another,b),ref.run(another,a));
    }
  }finally{for(const f of [ref,actual,watch,prefix])f.run.close();}
});

test('one ordinal per complete winner preserves the expanded order at the checkpoint boundary',()=>{
  const {attention:{top,idx,idxHeads},compression}=profile.parameters;
  for(const pool of new Set(compression.filter(Boolean))){
    const config={pool,top,idx,idxHeads},domain=poolDomain(config);
    assert.equal(domain.lengthAt(top+pool-2),top+pool-1);
    const q=new Float32Array(idx*idxHeads).fill(1);
    const leases=new Set(),dot={take(n){const x=new Float32Array(n);leases.add(x);return x;},
      give(x){assert.ok(leases.delete(x));}};
    let done;
    for(let i=0;i<=top/pool;i++){
      const row=new Float32Array(idx);row[0]=i;
      done={ordinal:i,row,previous:done};
    }
    for(let tail=0;tail<pool;tail++){
      const position=top+pool+tail-1,length=domain.lengthAt(position);
      const request={config,position,length,dot,inputs:[q,{done}]};
      const view=selectPools({...request,compact:true});
      assert.equal(view.lease.length,top/pool);
      assert.equal(leases.size,1);
      const expected=selectPools(request);
      for(let j=0;j<length;j++){
        assert.equal(view.at(j),j+pool);
        assert.equal(view.at(j),expected[j]);
      }
      dot.give(view.lease);
      assert.equal(leases.size,0);
    }
    assert.throws(()=>poolDomain({...config,top:top+1}));
  }
});
