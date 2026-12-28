import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {columnMap} from '../src/prism/columns.mjs';
import planeSources from '../prism/planes-runtime.json' with {type:'json'};
const runtime=identity(planeSources);
import {identity} from '../src/prism/intent.mjs';
import profile from '../prism/trunk.json' with {type:'json'};
import target from '../prism/planes-trunk.json' with {type:'json'};
import stream from '../prism/prediction-stream.json' with {type:'json'};
import residual from '../prism/prediction-residual.json' with {type:'json'};

const repeated=size=>({broadcast:true,size}),split=size=>({broadcast:false,size});
test('an ordered column join shares the broadcast operand and preserves source bits',()=>{
  const plan=columnMap([repeated(2),split(1),repeated(1)],3,4,2);
  const invoke=plan.open(plan.bytes),observed=[];
  const input=[Float32Array.of(1,-0),Float32Array.of(2,3,4),Float32Array.of(-1)];
  const result=invoke(input,row=>{
    observed.push([...row]);
    return row.subarray(1,3);
  },x=>x.slice());
  assert.deepEqual(observed,[[1,-0,2,-1],[1,-0,3,-1],[1,-0,4,-1]]);
  assert.deepEqual([...result],[-0,2,-0,3,-0,4]);
  assert.deepEqual([...input[0]],[1,-0]);
  assert.equal(plan.bytes,(4+3*2)*Float32Array.BYTES_PER_ELEMENT);
});

test('column geometry changes binding while incidence changes the expression',()=>{
  const a=columnMap([repeated(1),split(2)],2,3,2);
  const b=columnMap([repeated(2),split(1)],3,3,2);
  const c=columnMap([split(1),repeated(2)],2,3,2);
  assert.equal(a.definition,b.definition);
  assert.notEqual(a.binding,b.binding);
  assert.notEqual(a.definition,c.definition);
  const provider=identity('column comparison');
  const evidence=a.requirements.map(({key})=>({requirement:key,receipt:identity({provider,key})}));
  const check=(p,r,receipt)=>p===provider&&receipt===identity({provider,key:r.key});
  const candidate={provider,evidence};
  assert.equal(a.eligible([candidate],check).length,1);
  assert.equal(c.eligible([candidate],check).length,0);
  const missing=a.requirements.find(r=>r.relation==='index').key;
  assert.equal(a.eligible([{provider,evidence:evidence.filter(e=>e.requirement!==missing)}],check).length,0);
});

test('the column provider refuses incomplete domains, short storage and reentrant use',()=>{
  assert.throws(()=>columnMap([split(2)],2,3,1),/width/);
  assert.throws(()=>columnMap([repeated(2)],Number.MAX_SAFE_INTEGER,2,2),/domain/);
  const p=columnMap([split(2)],2,2,1);
  assert.throws(()=>p.open(p.bytes-1),/workspace/);
  const invoke=p.open(p.bytes),x=[Float32Array.of(1,2,3,4)];
  assert.throws(()=>invoke([x[0].slice(1)]),/view/);
  assert.throws(()=>invoke(x,row=>row),/result/);
  assert.throws(()=>invoke(x,()=>invoke(x)),/view/);
  assert.deepEqual([...invoke(x,row=>row.subarray(0,1),y=>y.slice())],[1,3]);
});

test('both admissible prediction graphs account for the entire checkpoint and the resumed draft',()=>{
  const {h,streams,layers,predictions,attention}=profile.parameters;
  const layer=layers-predictions;
  const slots=streams*h;
  const join=columnMap([repeated(h),split(h)],streams,h+h,h);
  for(const r of [stream,residual]){
    assert.equal(r.target,target.binding);
    assert.equal(r.runtime,runtime);
    assert.equal(r.reference,kappa(readFileSync('tools/prediction-reference.cpp')));
    assert.equal(r.operands,profile.count);
    assert.equal(r.projection,join.binding);
    assert.equal(r.join,join.definition);
    assert.equal(r.scratch,join.bytes);
    assert.deepEqual(r.inputs,target.tokens);
    assert.equal(r.steps.length,target.steps.length);
    assert.ok(r.steps.length>r.inputs.length);
    const boundary=r.steps[r.inputs.length-1];
    assert.equal(r.checkpoint.pin.key,boundary.key);
    assert.equal(r.checkpoint.pin.prediction,boundary.prediction);
    assert.equal(r.checkpoint.pin.binding,r.head);
    assert.equal(r.restore.bytes,r.checkpoint.bytes);
    assert.ok(r.restore.bytes>0);
    assert.equal(r.restore.products+r.restore.weightBytes,0);
    for(const [i,{token,checked}] of r.steps.entries()){
      const input=i+1<r.inputs.length?r.inputs[i+1]:
        i+1===r.inputs.length?target.steps[i].token:r.steps[i-1].prediction;
      assert.equal(token,input);
      if(i<r.inputs.length)assert.equal(checked.target.words,slots);
      else assert.equal(checked.target,undefined);
      assert.equal(checked['mtp_tok_embd-'+layer].words,h);
      for(const label of ['mtp_enorm','mtp_hnorm','mtp_eh_proj'])
        assert.equal(checked[label+'-'+layer].words,slots);
      assert.equal(checked['attn_pregate-'+layer].words,attention.d*attention.heads);
      assert.equal(checked.result_norm.words,h);
      assert.equal(checked.hidden.words,slots);
      assert.equal(checked.scores.words,target.comparisons[i].logits);
      for(const row of Object.values(checked))assert.match(row.digest,/^blake3:[a-f0-9]{64}$/);
    }
  }
});

test('different RMS reduction axes preserve shared inputs and separate causal successors',()=>{
  assert.deepEqual(stream.axes,['h']);
  assert.deepEqual(residual.axes,['h','streams']);
  for(const key of ['target','provider','projection','runtime'])assert.equal(stream[key],residual[key]);
  for(const key of ['binding','head','subject','requirements'])assert.notEqual(stream[key],residual[key]);
  for(const key of ['address','equivalent','key'])assert.notEqual(stream.checkpoint.pin[key],residual.checkpoint.pin[key]);
  const layer=profile.parameters.layers-profile.parameters.predictions;
  for(const i of stream.inputs.keys()){
    const a=stream.steps[i],b=residual.steps[i];
    assert.equal(a.token,b.token);
    for(const name of ['target','mtp_tok_embd-'+layer,'mtp_enorm-'+layer])assert.deepEqual(a.checked[name],b.checked[name]);
    for(const name of ['mtp_hnorm-'+layer,'mtp_eh_proj-'+layer,'hidden','scores'])
      assert.notEqual(a.checked[name].digest,b.checked[name].digest);
    assert.notEqual(a.key,b.key);
  }
  assert.ok(stream.steps.some((s,i)=>s.prediction!==residual.steps[i].prediction));
});
