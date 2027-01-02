import test from 'node:test';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {propose} from '../prism/obligations/proposal.mjs';
import {bind} from '../tools/platform/propose.mjs';
import {contract} from '../tools/graph-cost/policy.mjs';
import receipt from '../prism/graph-cost/admission.json' with {type:'json'};
import request from '../prism/graph-cost/proposal.json' with {type:'json'};

test('the target determines legal proposal operations, types and result',()=>{
  for(const edit of [
    r=>r.target+='-other',
    r=>r.scope='release',
    r=>r.output='comparison',
    r=>r.expressions.trial[0]='promote',
    r=>r.expressions.elapsed[1]='trial',
    r=>r.expressions.work.pop(),
    r=>r.expressions.work[2]='routed',
    r=>r.expressions.volume.reverse(),
    r=>r.expressions.volume.splice(2,2,'occupancy','transport'),
    r=>r.expressions.hidden=['bind','platform','release']
  ]){
    const r=structuredClone(request);edit(r);
    assert.throws(()=>propose(r,contract),undefined,String(edit));
  }
  const rename=structuredClone(request);
  rename.expressions.price=rename.expressions.comparison;
  delete rename.expressions.comparison;
  rename.expressions.trial[1]='price';
  assert.deepEqual(propose(rename,contract).model,receipt.validation.prismModel);
});

test('admission requires the complete evidence graph even with a valid UML event',()=>{
  const evaluate=bind(request,contract,receipt);
  const facts=new Map(Object.keys(contract.inputs).map(k=>[k,identity(k)]));
  const allow=evaluate(facts);
  assert(allow.admitted);
  assert.equal(allow.scope,'diagnostic');
  for(const k of facts.keys()){
    const denied=new Map(facts);denied.delete(k);
    const result=evaluate(denied);
    assert(!result.admitted);
    assert.deepEqual(result.missing,[k]);
    assert.notEqual(result.program,allow.program);
    assert.deepEqual(evaluate(facts),allow);
  }
  assert.throws(()=>evaluate(new Map([['release','yes']])));
  assert.throws(()=>evaluate(new Map([['self-authorization',identity(true)]])));
  const changed=evaluate(new Map(facts).set('observer',identity('new')));
  assert.notEqual(changed.program,allow.program);
});
test('reject a substituted Console result, a template, a broken negative vector or a premature settlement',()=>{
  for(const edit of [
    r=>r.validation.templateGenerated=true,
    r=>r.validation.semanticChecks.oplLinksClosed=false,
    r=>r.broken.complete=true,
    r=>r.premature.executionResult.nextState=0,
    r=>r.wasm.modelKappa=r.broken.modelKappa,
    r=>r.runs.find(v=>v.executionResult.kappaEval).executionResult.kappaEval=0,
    r=>r.runs.pop()
  ]){
    const r=structuredClone(receipt);edit(r);
    assert.throws(()=>bind(request,contract,r),undefined,String(edit));
  }
});

test('replay the exact API exchange without giving the author a way to assert coherence',async()=>{
  const {compile}=await import('../tools/platform/propose.mjs');
  const model=receipt.validation.prismModel;
  const states=[];
  const replay=async(name,{prismModel,action,...vector})=>{
    if(name==='prism_model_graph'){
      assert.equal(action,'validate_completeness');
      if(!prismModel.modelKappa){
        assert.deepEqual(prismModel.facets.opl.objects,model.facets.opl.objects.slice(0,-1));
        return receipt.broken;
      }
      assert.deepEqual(prismModel,model);
      return receipt.validation;
    }
    assert.deepEqual(prismModel,model);
    if(name==='prism_compile'){
      assert.equal(action,'compile_wasm');
      return receipt.wasm;
    }
    assert.equal(name,'prism_run_app');
    states.push(vector);
    return [...receipt.runs,receipt.premature].find(({executionResult:r})=>
      r.state===vector.state&&r.event===receipt.wasm.umlEventIndex[vector.event]&&
      r.x===vector.x&&r.y===vector.y);
  };
  assert.deepEqual(await compile(request,contract,replay),receipt);
  assert.equal(states.length,receipt.runs.length+1);
  await assert.rejects(compile(request,contract,async()=>receipt.validation));
});
