// Real forward passes. The saved causal fork must outlive its worker.
// A comparison covers token ranks and scores, independent of text decoding.
import {withForkWorkers} from './fork-worker.mjs';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';

await withForkWorkers(async(open,trial)=>{
  const worker=test=>open(async({call,state,id_slot,workingSet})=>{
    async function run(last,cache_prompt=true){
      const prompt=[1,2,3,4,5,6,7,8,last];
      const result=await call('/completion',{id_slot,prompt,cache_prompt,
        temperature:0,n_predict:1,n_probs:5,post_sampling_probs:false});
      const {cache_n:cached,prompt_n:fresh,prompt_ms:ms}=result.timings;
      assert.equal(cached+fresh,prompt.length);
      assert.equal(result.completion_probabilities[0].top_logprobs.length,5);
      const memory=workingSet();
      assert.ok(memory.workspace>0&&memory.mapped>=memory.workspace);
      const sample={cached,fresh,ms,scores:identity(result.completion_probabilities),memory};
      console.error(JSON.stringify(sample));
      return sample;
    }
    await test(run,state);
  });
  await worker(async(run,state)=>{
    trial.original=await run(9);
    trial.divergent=await run(10);
    trial.save=await state('save');
    console.error(JSON.stringify(trial.save));
    assert.ok(trial.save.branches>0&&trial.save.branch_bytes>0);
    trial.live=await run(11);
  });
  await worker(async(run,state)=>{
    trial.restore=await state('restore');
    console.error(JSON.stringify(trial.restore));
    assert.equal(trial.restore.branches,trial.save.branches);
    assert.equal(trial.restore.branch_bytes,trial.save.branch_bytes);
    assert.equal(trial.restore.n_read,trial.save.n_written);
    trial.resumed=await run(11);
    trial.control=await run(11,false);
    assert.ok(trial.live.cached>0);
    assert.equal(trial.resumed.cached,trial.live.cached);
    assert.equal(trial.control.cached,0);
    assert.equal(trial.resumed.scores,trial.live.scores);
    assert.equal(trial.resumed.scores,trial.control.scores);
  });
});
