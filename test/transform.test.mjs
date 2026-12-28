import test from 'node:test';
import assert from 'node:assert/strict';
import {lower} from '../src/prism/transform.mjs';
import {routed} from '../src/prism/qwen.mjs';
import {identity} from '../src/prism/intent.mjs';
import program from '../prism/transform.json' with {type:'json'};
import layout from '../prism/tensor-layout.json' with {type:'json'};
import graph from '../prism/harness-model.json' with {type:'json'};

function dense(){
  const p=structuredClone(program);
  p.axes=['row','row'];
  p.weights=[{name:'kernel',domain:1,axes:[0,1]}];
  p.inputs=[p.inputs[0]];
  p.steps=[{op:'dot',args:[{weight:0},{input:0}],reduce:[0]}];
  return p;
}

test('one contraction definition covers dense and routed incidence and arbitrary family sizes',()=>{
  const matrix=lower(dense());
  assert.equal(matrix.plan[0].operation,routed.plan[0].operation);
  assert.notEqual(matrix.definition,routed.definition);
  assert.equal(matrix.plan[0].select,null);
  assert.deepEqual(matrix.plan[0].axes,[1]);
  assert.deepEqual(matrix.plan[0].reduction,[0]);
  assert.deepEqual(matrix.family().bind(0,[256,512],18).shape,[256,512]);
  assert.throws(()=>matrix.family().bind(0,[256,512,1],18),/indexed/);
  assert.equal(routed.definition,graph.facets.desiredState.execution.paging.transformation);
  const layers=new Map();
  for(const {projection:p} of layout.layout)if(p){
    const bound=layers.get(p.family)??new Set();
    assert.ok(routed.ports[p.index]);
    assert.equal(bound.has(p.index),false);
    bound.add(p.index);
    layers.set(p.family,bound);
  }
  assert.ok(layers.size);
  for(const slots of layers.values())assert.equal(slots.size,routed.ports.length);
  const plan=routed.plan;
  assert.equal(plan.length,program.steps.length);
  for(const [n,m,e] of [[256,512,1],[4096,1024,512],[32768,8192,65536]]){
    const family=routed.family();
    const down=family.bind(2,[m,n,e],21);
    const gate=family.bind(0,[n,m,e],18);
    const up=family.bind(1,[n,m,e],21);
    const operations=family.resolve();
    assert.equal(operations[0].selection,operations[1].selection);
    assert.equal(operations[0].selection,operations[5].selection);
    assert.equal(operations[0].dependencies[1],operations[1].dependencies[1]);
    assert.equal(operations[5].dependencies[1].step,4);
    for(const p of [gate,up,down]){
      assert.equal(p.definition,routed.definition);
      assert.equal(p.uses[0].operation,matrix.plan[0].operation);
    }
    assert.equal(routed.plan,plan);
  }
});

test('alpha renaming and binder renumbering preserve identity, asymmetric argument changes do not',()=>{
  const p=structuredClone(program);
  p.weights.forEach(w=>w.name='same');
  p.inputs.forEach(v=>v.name='same');
  p.axes.fill('same');
  const rename=i=>p.axes.length-1-i;
  for(const operand of [...p.inputs,...p.weights])operand.axes=operand.axes.map(rename);
  for(const step of p.steps) {
    if(step.select)step.select.axis=rename(step.select.axis);
    if(step.reduce)step.reduce=step.reduce.map(rename);
    if(step.op==='sigmoid')step.op='renamed';
  }
  p.operators.renamed=p.operators.sigmoid;
  delete p.operators.sigmoid;
  const other=lower(p);
  assert.equal(other.definition,routed.definition);
  const {candidate,verify}=evidence(routed.requirements);
  assert.deepEqual(other.eligible([{operations:[]},candidate],verify),[candidate]);
  p.steps[0].args[0].weight=1;
  p.steps[1].args[0].weight=0;
  assert.notEqual(lower(p).definition,routed.definition);
});

test('one shared kernel can consume independent inputs, and both dependencies remain explicit',()=>{
  const p=dense();
  p.inputs.push({...p.inputs[0],name:'second'});
  p.steps.push({op:'dot',args:[{weight:0},{input:1}],reduce:[0]},
    {op:'mul',args:[{step:0},{step:1}]});
  const shared=lower(p);
  assert.equal(shared.ports.length,1);
  assert.equal(shared.ports[0].uses.length,2);
  const f=shared.family();
  f.bind(0,[256,512],21);
  const [left,right]=f.resolve();
  assert.equal(left.dependencies[0],right.dependencies[0]);
  assert.notEqual(left.dependencies[1],right.dependencies[1]);
  assert.notEqual(left.op.key,right.op.key);
});

test('fused and separate physical tensors resolve to the same logical expressions',()=>{
  const n=256,m=32,e=3;
  const resolve=fused=>{
    const f=routed.family();
    for(const i of [0,1])f.bind(i,[n,m,e],21,{
      address:identity(fused?'fused':i),offset:[0,fused?i*m:0,0],extents:[n,fused?2*m:m,e]});
    f.bind(2,[m,n,e],18);
    return f.resolve();
  };
  const a=resolve(false),b=resolve(true);
  assert.deepEqual(a.map(x=>x.op.key),b.map(x=>x.op.key));
  const [left,right]=b.map(x=>x.dependencies[0].physical);
  assert.equal(left.address,right.address);
  assert.equal(right.base,n*m);
  assert.equal(right.strides[2],2*n*m);
  // Different strides must address exactly the same logical coefficients.
  for(const i of [0,1])for(let expert=0;expert<e;expert++){
    const separate=a[i].dependencies[0].physical,fused=b[i].dependencies[0].physical;
    assert.equal(fused.base+expert*fused.strides[2],(2*expert+i)*n*m);
    assert.equal(separate.base+expert*separate.strides[2],expert*n*m);
  }
  assert.throws(()=>routed.family().bind(0,[n,m,e],21,{
    address:identity('fused'),offset:[0,m+1,0],extents:[n,2*m,e]}),/physical view/);
});

test('additional declared operators and causal operands require no syntax changes',()=>{
  const p=dense();
  p.domains.push({kind:'state',semantics:'prior recurrent value'});
  p.inputs.push({name:'prior',axes:[1],domain:p.domains.length-1});
  p.operators.normalize={inputs:[0],output:0,relation:'pointwise',
    semantics:'scale by a precomputed reciprocal',requires:['exact multiply'],equivalences:[]};
  p.steps.push({op:'normalize',args:[{step:0}],state:[1]});
  const original=lower(p);
  assert.equal(original.plan.at(-1).state.length,1);
  p.steps.at(-1).state=[];
  assert.notEqual(lower(p).definition,original.definition);
  p.steps.at(-1).state=[0];
  assert.throws(()=>lower(p),/predecessor/);
});

test('incompatible numerical, physical and reduction domains fail before execution',()=>{
  const p=dense();
  p.operators.dot.semantics='tree reduction';
  assert.notEqual(lower(p).definition,lower(dense()).definition);
  p.steps[0].reduce=[9];
  assert.throws(()=>lower(p),/axis/);
  p.steps[0].reduce=[0];
  p.weights[0].domain=0;
  assert.throws(()=>lower(p),/numerical/);
  const f=routed.family();
  assert.throws(()=>f.bind(0,[1024,512,16],999),/codec/);
  f.bind(0,[1024,512,16],21);
  assert.throws(()=>f.finish(),/Missing/);
  assert.throws(()=>f.bind(0,[1024,512,16],21),/Invalid/);
  assert.throws(()=>f.bind(1,[1024,256,16],18),/axis/);
  assert.throws(()=>f.bind(1,[1024,512,8],18),/axis/);
  assert.throws(()=>f.bind(2,[256,1024,16],18),/axis/);
});

function evidence(requirements){
  const provider=identity('independent fixture');
  const trusted=new Map(requirements.map(({key})=>[key,identity({provider,key})]));
  return {candidate:{provider,evidence:[...trusted].map(([requirement,receipt])=>({requirement,receipt}))},
    verify:(p,r,witness)=>provider===p&&trusted.get(r.key)===witness};
}

test('selection needs independent index, representation and execution evidence',()=>{
  const matrix=lower(dense());
  const p=structuredClone(program);
  p.steps=p.steps.slice(0,1);
  p.weights=p.weights.slice(0,1);
  const indexed=lower(p);
  const {candidate,verify}=evidence(matrix.requirements);
  assert.equal(matrix.eligible([candidate],verify).length,1);
  assert.equal(indexed.eligible([candidate],verify).length,0);
  assert.equal(indexed.plan[0].operation,matrix.plan[0].operation);
  assert.notEqual(indexed.plan[0].indices,matrix.plan[0].indices);
  const f=indexed.family();
  f.bind(0,[256,512,8],18);
  const req=f.requirements(),proof=evidence(req);
  assert.equal(f.eligible([proof.candidate],proof.verify).length,1);
  assert.equal(f.eligible([proof.candidate]).length,0);
  for(const relation of ['mathematical','index','representation','execution']){
    const incomplete={...proof.candidate,evidence:proof.candidate.evidence.filter(e=>
      !req.some(r=>r.relation===relation&&r.key===e.requirement))};
    assert.equal(f.eligible([incomplete],proof.verify).length,0);
  }
  const other=indexed.family();
  other.bind(0,[256,512,8],21);
  assert.equal(other.eligible([proof.candidate],proof.verify).length,0);
});

test('the GGUF importer partitions fused gate/up and preserves the physical down stage',async()=>{
  const {importLayout}=await import('../tools/import-layout.mjs');
  const {bindPhysical}=await import('../src/prism/physical.mjs');
  function load(roles){
    const tensors=roles.map(role=>{
      const name='blk.0.ffn_'+role+'_exps.weight';
      const raw=Buffer.alloc(12+name.length);
      raw.writeBigUInt64LE(BigInt(name.length));
      raw.write(name,8);
      raw.writeUInt32LE(3,8+name.length);
      return {raw,name};
    });
    return importLayout([{header:{tensors}}],{root:identity('fixture'),shards:[{entries:tensors}]}).layout;
  }
  const [down,fused]=load(['down','gate_up']);
  assert.deepEqual(fused.projection.ports,[0,1]);
  assert.equal(fused.projection.consumers,2);
  assert.equal(down.projection.index,1);
  const f=routed.family();
  bindPhysical(f,down.projection,[512,1024,256],18);
  bindPhysical(f,fused.projection,[1024,1024,256],21,identity('fused'));
  const [gate,up]=f.finish();
  assert.equal(up.physical.base,512*1024);
  assert.equal(gate.physical.address,up.physical.address);
  assert.throws(()=>load(['gate','gate_up','down']),/coverage/);
  assert.throws(()=>load(['down','up']),/coverage/);
  assert.throws(()=>bindPhysical(routed.family(),fused.projection,[256,513,2],18,identity('odd')),/packed/);
});
