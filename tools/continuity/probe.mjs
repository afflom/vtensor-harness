// A new consumer shares the entire input and none of the first consumer's
// subsequent output. Never infer token equality from text or tool structure.
import assert from 'node:assert/strict';
import {withForkWorkers} from '../fork-worker.mjs';
import {identity} from '../../src/prism/intent.mjs';

await withForkWorkers(async(open,trial)=>{
  const source=[1,2,3,4,5,6,7,8,9];
  const request=(prompt,n_predict,cache_prompt=true)=>({
    prompt,n_predict,cache_prompt,temperature:0,n_probs:5,
    post_sampling_probs:false,return_tokens:true
  });
  let next;
  const measure=async(call,body)=>{
    const start=performance.now();
    const result=await call('/completion',body);
    const {cache_n:cached,prompt_n:fresh}=result.timings;
    assert.equal(cached+fresh,body.prompt.length);
    assert.equal(result.completion_probabilities.length,body.n_predict);
    for(const row of result.completion_probabilities)
      assert.equal(row.top_logprobs.length,body.n_probs);
    return {cached,fresh,elapsedMs:performance.now()-start,
      request:identity(body.prompt),answer:identity([result.tokens,result.content,result.completion_probabilities])};
  };
  await open(async({call,state})=>{
    const original=await call('/completion',request(source,3));
    assert.equal(original.tokens.length,3);
    trial.input=source.length;
    trial.generated=original.tokens.length;
    next=[...source,source.find(t=>t!==original.tokens[0])];
    const saved=await state('save');
    assert(saved.branches>0&&saved.branch_bytes>0);
    trial.retained={cuts:saved.branches,bytes:saved.branch_bytes,positions:saved.n_saved};
    assert(trial.retained.positions>source.length);
    trial.live=await measure(call,request(next,1));
    console.error('live',trial.live);
  });
  await open(async({call,state})=>{
    const restored=await state('restore');
    assert.equal(restored.branches,trial.retained.cuts);
    assert.equal(restored.branch_bytes,trial.retained.bytes);
    trial.reopened=await measure(call,request(next,1));
    trial.cold=await measure(call,request(next,1,false));
    assert.equal(trial.cold.cached,0);
    for(const row of [trial.live,trial.reopened]){
      assert.equal(row.cached,source.length);
      assert.equal(row.fresh,next.length-source.length);
      assert.equal(row.answer,trial.cold.answer);
    }
  });
});
