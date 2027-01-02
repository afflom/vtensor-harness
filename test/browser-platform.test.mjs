import test from 'node:test';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {platform,operation} from '../prism/obligations/platform.mjs';
import {standards,admitBoard} from '../tools/platform/compile.mjs';
import witness from '../prism/platform/standards.json' with {type:'json'};
import harness from '../prism/harness-model.json' with {type:'json'};
import board from '../bare-metal/context/system/board.json' with {type:'json'};

test('withdrawal propagates only to the affected platform bindings',()=>{
  const common={kernel:'k',requirements:['a','b']};
  const targets=['one','two'].map(api=>({...common,api,model:api,implementation:api+'-linked',emission:api+'-policy'}));
  const {outputs,standards:shared,resolve}=platform(targets,new Map([['a','A'],['b','B']]));
  const values=new Map([...shared.values()].map((index,i)=>[index,['A','B'][i]]));
  for(const t of targets){
    const {modelInput,linkedInput}=outputs.get(t.api);
    values.set(modelInput,identity([t.model,t.emission]));
    values.set(linkedInput,t.implementation);
  }
  const full=resolve(values);
  assert.deepEqual(full.plan.residual,[]);
  assert.equal(resolve(values).evaluated,0);
  const a=outputs.get('one'),b=outputs.get('two');
  values.delete(a.linkedInput);
  const changed=resolve(values);
  assert.deepEqual(changed.plan.residual,[a.linkedInput,a.target]);
  assert.equal(changed.plan.terms[b.target],full.plan.terms[b.target]);
  values.set(a.linkedInput,values.get(b.linkedInput));
  assert.throws(()=>resolve(values));
  values.set(a.linkedInput,targets[0].implementation);
  values.delete([...shared.values()][0]);
  const absent=resolve(values);
  for(const {contract,target} of [a,b]){
    assert(absent.plan.residual.includes(contract));
    assert(absent.plan.residual.includes(target));
  }
});
test('a new browser operation gets no permissions or state from another invocation',()=>{
  const api=harness.facets.api.browser;
  for(const action of api.operations){
    const p=operation(harness.modelKappa,api,action);
    const proved=Object.fromEntries([...p.leaves.keys()].map(k=>[k,true]));
    assert(p.resolve(proved).established);
    assert(!p.resolve(Object.create(proved)).established);
    assert(!p.resolve({}).established);
    assert.equal(p.resolve({}).evaluated,0);
  }
  assert.throws(()=>operation(harness.modelKappa,api,'undeclared'));
});
test('a catalog check cannot replace authority or authenticate an altered board',async()=>{
  for(const change of [r=>r.negativeChecks=0,r=>r.failedChecks++,r=>r.standardId=witness.verifications.at(-1).standardId]){
    const candidate=structuredClone(witness);
    change(candidate.verifications[0]);
    assert.throws(()=>standards(candidate));
  }
  const changed=structuredClone(board);
  changed.admission.prismModel.facets.api.operations.pop();
  await assert.rejects(admitBoard(changed));
});
test('browser release replays the platform and application admission checks',async()=>{
  const {verify}=await import('../tools/platform/verify.mjs');
  const result=await verify();
  assert.match(result,/^blake3:[a-f0-9]{64}$/);
});
