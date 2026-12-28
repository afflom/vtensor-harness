import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {product} from '../src/prism/qwen.mjs';
import model from '../prism/harness-model.json' with {type:'json'};
import cpu from '../prism/encoded-comparison.json' with {type:'json'};
import layers from '../prism/decoder-comparison.json' with {type:'json'};
import extents from '../prism/extent-restart.json' with {type:'json'};
import cpuRestart from '../prism/restart.json' with {type:'json'};
import semantic from '../prism/semantic-trunk.json' with {type:'json'};
import semanticRestart from '../prism/semantic-restart.json' with {type:'json'};
import portable from '../prism/provider-trajectory.json' with {type:'json'};
import cpuCold from '../prism/cpu-cold-restart.json' with {type:'json'};
import portableCold from '../prism/provider-cold-restart.json' with {type:'json'};
import portableRestart from '../prism/provider-restart.json' with {type:'json'};
import worker from '../prism/worker-restart.json' with {type:'json'};
import api from '../prism/handoff.json' with {type:'json'};
import trial from '../prism/verification.json' with {type:'json'};

test('reopening the native file for every layer position retains the reference trajectory',()=>{
  assert.equal(extents.comparison,identity(layers));
  assert.equal(extents.results.length,layers.qwen.steps.length);
  for(const [i,row] of extents.results.entries()){
    const step=layers.qwen.steps[i];
    assert.equal(row.position,i);
    assert.equal(row.output,step.output);
    assert.equal(row.successor,step.successor);
    assert.equal(row.observations,Object.keys(step.activations).length);
    assert.equal(row.reads,0);
    assert.equal(row.products,0);
    assert.equal(row.restored>0,i>0);
    assert.ok(row.fetched>0&&row.written>0);
  }
});

for(const [name,restart,control] of [['CPU',cpuRestart,cpu],['portable',portableRestart,portable],['semantic',semanticRestart,semantic]])
test(name+' Qwen processes restore the complete prefix without weight reads or products',()=>{
  const {before,resumes,comparison,scope}=restart;
  assert.equal(comparison,identity(control));
  assert.equal(scope,identity({comparison,prompt:control.tokens}));
  assert.equal(before.steps.length,control.tokens.length);
  assert.equal(resumes.length,control.steps.length-control.tokens.length);
  assert.ok(resumes.length>0);
  assert.deepEqual([...before.steps,...resumes.flatMap(r=>r.steps)],
    control.steps.map(({input,token,predecessor,successor,scores})=>({input,token,predecessor,successor,scores})));
  let last=before;
  for(const next of resumes){
    const {restored,confirmed}=next;
    assert.equal(next.steps.length,1);
    assert.equal(restored.equivalent,last.retained.equivalent);
    assert.equal(confirmed.address,last.retained.address);
    assert.equal(confirmed.costs.writes,0);
    assert.equal(confirmed.costs.reusedBytes,0);
    assert.equal(confirmed.costs.verifyMicros,0);
    assert.equal(confirmed.costs.linked,1);
    assert.equal(restored.products,0);
    assert.equal(restored.reads,0);
    assert.ok(last.products>0&&next.products>0);
    assert.ok(restored.bytes>0);
    if(last===before){
      assert.equal(restored.costs.readBytes,last.retained.costs.writtenBytes);
      assert.equal(restored.costs.reads,last.retained.costs.writes);
    }else assert.ok(last.retained.costs.linked>0);
    last=next;
  }
});

test('sharing authority changes neither the stored result nor any continuation',()=>{
  for(const [fresh,shared] of [[cpuCold,cpuRestart],[portableCold,portableRestart]]){
    assert.ok(shared.authenticationMs>0);
    assert.equal(shared.comparison,fresh.comparison);
    assert.equal(shared.scope,fresh.scope);
    assert.deepEqual(shared.before.steps,fresh.before.steps);
    assert.equal(shared.before.retained.address,fresh.before.retained.address);
    assert.equal(shared.resumes.length,fresh.resumes.length);
    for(const [i,step] of shared.resumes.entries()){
      assert.deepEqual(step.steps,fresh.resumes[i].steps);
      assert.equal(step.confirmed.address,fresh.resumes[i].confirmed.address);
      assert.equal(step.restored.equivalent,fresh.resumes[i].restored.equivalent);
      assert.equal(step.products,fresh.resumes[i].products);
    }
  }
});

test('the package reload and private worker restart reproduce uninterrupted follow-up scores and prompt reuse',()=>{
  assert.equal(api.executableSha256,trial.executableSha256);
  for(const evidence of [api,worker]){
    assert.equal(evidence.weights,product.root);
    assert.equal(evidence.modelKappa,model.modelKappa);
    assert.equal(evidence.first.cached,0);
    assert.equal(evidence.first.answer,'4');
    assert.equal(evidence.first.scores,worker.first.scores);
  }
  assert.equal(worker.saved.n_saved,worker.restored.n_restored);
  assert.equal(worker.saved.n_written,worker.restored.n_read);
  assert.ok(api.saved.bytes>0&&api.saved.positions>0);
  assert.equal(api.saved.bytes,worker.saved.n_written);
  assert.equal(api.saved.positions,worker.saved.n_saved);
  for(const result of [worker.control,worker.continuation,api.next]){
    assert.equal(result.answer,'3');
    assert.equal(result.scores,worker.control.scores);
    assert.equal(result.cached,api.saved.positions);
    assert.equal(result.fresh,worker.control.fresh);
    assert.equal(result.generated,worker.control.generated);
    assert.ok(result.fresh>0);
  }
  assert.equal(api.next.usage.prompt_tokens,api.next.cached+api.next.fresh);
});
