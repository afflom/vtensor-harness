import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {museDecoder,qwenRecurrentDecoder} from '../src/prism/decoders.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {occurrences,realize} from '../src/prism/realizations.mjs';
import {bindTransition,contractRows,observations} from '../src/prism/transition.mjs';
import {relinearize,moves} from '../tools/relinearize.mjs';
import expected from '../prism/planes-layers.json' with {type:'json'};
import report from '../prism/relations.json' with {type:'json'};

for(const [name,build] of [['muse',museDecoder],['qwen',qwenRecurrentDecoder]]){
  test(name+' preserves native intermediates and causal outputs under a different topological order',()=>{
    assert.equal(report.runtime,runtime);
    assert.equal(report.control,identity(expected));
    assert.equal(report.guest,kappa(readFileSync('dist/compiled-graph.wasm')));
    assert.equal(report.activation,kappa(readFileSync('dist/planes.wasm')));
    for(const key of ['reference','provider'])assert.equal(report[key],expected[key]);
    const desc=build().specialize(undefined,nonlinearLaws);
    const reordered=relinearize(desc,moves[name]);
    const result=report[name];
    assert.deepEqual(result.order,reordered.labels);
    assert.deepEqual(result.successors,reordered.program.successors);
    assert.equal(result.definition,desc.program.definition);
    for(const key of ['definition','binding','steps','operands'])assert.deepEqual(result[key],expected[name][key]);
    for(const key of ['delta','hyper','residentInputBytes','stateBytes'])assert.equal(result.stats[key],expected[name].stats[key]);
    assert.equal(result.stats.stateBytes,0);
    assert.equal(result.states.length,result.steps.length);
    for(const {address,equivalent,bytes,restored,reads,products} of result.states){
      assert.match(address,/^blake3:[a-f0-9]{64}$/);
      assert.match(equivalent,/^blake3:[a-f0-9]{64}$/);
      assert.ok(bytes>0&&restored>0);
      assert.equal(reads,0);
      assert.equal(products,0);
    }
  });
}

test('repeated mathematical keys keep distinct occurrence lifetimes',()=>{
  const plan=[{op:{key:'one'}},{op:{key:'one'}}];
  const latest={step:1,key:'one'};
  const e={op:{deps:[0,1]},dependencies:[latest,latest]};
  assert.deepEqual(occurrences(e,plan).dependencies.map(r=>r.step),[0,1]);
  assert.throws(()=>occurrences({...e,op:{deps:[0]}},plan),/dependency/);
  assert.throws(()=>occurrences({...e,op:{deps:[1,0,1]}},plan),/dependency/);
});

test('fusion retains a shared sigmoid and refuses an unbound state projection',()=>{
  const e=(primitive,...dependencies)=>({primitive,op:{axes:[0]},dependencies,sources:dependencies.map(()=>[0])});
  const gate=e('sigmoid',{input:0}),other=e('double',{input:0}),mul=e('mul',{step:0},{step:1});
  const plan=[gate,other,mul];
  const projected=realize(plan,[],null,{}).physical[2];
  assert.equal(projected.combine,'gateProduct');
  assert.deepEqual(projected.dependencies,[{input:0},{step:1}]);
  const shared=realize([...plan,e('mul',{step:0},{step:2})],[],null,{}).physical;
  assert.equal(shared[2],mul);
  assert.equal(shared[3].combine,undefined);
  assert.throws(()=>realize([e('delta')],[{step:0}],nonlinearLaws,{}),/Unbound/);
  assert.throws(()=>realize([e('readout')],[],nonlinearLaws,{}),/Unbound/);
});

test('a separated Muse gate borrows the correct inputs through repeated window wrap',()=>{
  const desc=museDecoder(),variant=relinearize(desc,moves.muse);
  const cfg={h:2,ff:2,d:2,heads:1,groups:1,k:2,q:2,epsilon:1e-5,postEpsilon:1e-8,
    queryScale:1,theta:0,initial:[null,null],window:2};
  const operands=new Map(desc.program.ports.map((p,i)=>{
    const shape=p.axes.map(()=>2),data=Float32Array.from({length:2**shape.length},(_,j)=>Math.sin(i+j));
    return [p.role,{shape,address:kappa(new Uint8Array(data.buffer)),bytes:data.byteLength,format:0,
      read:(at,n)=>new Uint8Array(data.buffer,at,n)}];
  }));
  const project=new WebAssembly.Module(readFileSync('dist/decoder.wasm'));
  const open=(graph,observe)=>bindTransition(graph,cfg,operands).probe(
    contractRows(new WebAssembly.Instance(project).exports,process.availableMemory()),observe);
  const seen=[],expanded=[];
  const original=open(desc,observations(['logits','probabilities','attention'],(label,y)=>{
    if(label==='attention')expanded.push(y);
  }));
  const changed=open(variant,observations(['attention'],(_,y)=>seen.push(y)));
  let a,b;
  try{
    for(let i=0;i<=2*cfg.window;i++){
      const x=Float32Array.of(i+1,-i);
      const first=original(x,a),second=changed(x,b);
      assert.deepEqual(first,second);
      if(a){original.release(a);changed.release(b);}
      a=first.successor;b=second.successor;
    }
    assert.deepEqual(seen,expanded);
    assert.equal(original.stats().attention,undefined);
    assert.equal(changed.stats().attention.calls,seen.length);
    assert.equal(changed.stats().attention.heads,seen.length*cfg.heads);
  }finally{original.close();changed.close();}
  assert.equal(changed.stats().poolLiveBytes,0);
});
