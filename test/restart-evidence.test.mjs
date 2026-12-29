import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {product} from '../src/prism/qwen.mjs';
import model from '../prism/harness-model.json' with {type:'json'};
import control from '../prism/encoded-comparison.json' with {type:'json'};
import restart from '../prism/restart.json' with {type:'json'};
import worker from '../prism/worker-restart.json' with {type:'json'};
import api from '../prism/handoff.json' with {type:'json'};
import trial from '../prism/verification.json' with {type:'json'};

test('independent Qwen processes restore the complete prefix without weight reads or products',()=>{
  const {before,after,comparison,scope}=restart;
  assert.equal(comparison,identity(control));
  assert.equal(scope,identity({comparison,prompt:control.tokens}));
  assert.equal(before.steps.length,control.tokens.length);
  assert.ok(after.steps.length>0);
  assert.deepEqual([...before.steps,...after.steps],
    control.steps.map(({input,token,predecessor,successor,scores})=>({input,token,predecessor,successor,scores})));
  assert.equal(after.restored.equivalent,before.retained.equivalent);
  assert.equal(after.restored.products,0);
  assert.equal(after.restored.reads,0);
  assert.ok(before.products>0&&after.products>0);
  assert.ok(after.restored.bytes>0);
  assert.equal(after.restored.costs.readBytes,before.retained.costs.writtenBytes);
  assert.equal(after.restored.costs.reads,before.retained.costs.writes);
});

test('the package reload and private worker restart reproduce uninterrupted follow-up scores and prompt reuse',()=>{
  assert.equal(api.executableSha256,trial.executableSha256);
  assert.equal(api.stream.first.terminal,'[DONE]');
  assert.deepEqual(api.stream.saved.cuts,api.saved.cuts);
  assert.equal(api.stream.first.answer,api.first.answer);
  assert.equal(api.stream.next.cached,api.stream.saved.positions);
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
  for(const result of [worker.control,worker.continuation,api.next,api.stream.next]){
    assert.equal(result.answer,'3');
    assert.equal(result.scores,worker.control.scores);
    assert.equal(result.cached,api.saved.positions);
    assert.equal(result.fresh,worker.control.fresh);
    assert.equal(result.generated,worker.control.generated);
    assert.ok(result.fresh>0);
  }
  assert.equal(api.next.usage.prompt_tokens,api.next.cached+api.next.fresh);
});
