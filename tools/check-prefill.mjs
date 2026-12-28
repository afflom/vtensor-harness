// A test-only physical batch ends just before the user turn in this checkpoint's
// actual tool template. No batch override is installed in the product. Measure
// one token to compare the top five choices, without executing a proposed tool.
import {withForkWorkers} from './fork-worker.mjs';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {product} from '../src/prism/qwen.mjs';
const body=content=>({
  model:product.id,temperature:0,max_tokens:1,logprobs:true,top_logprobs:5,
  messages:[{role:'system',content:'Use the tool when asked.'},{role:'user',content}],
  tools:[{type:'function',function:{name:'now',parameters:{type:'object',properties:{}}}}]
});

await withForkWorkers(async(open,trial)=>{
  let prefix;
  const worker=test=>open(async({call,state,id_slot,workingSet})=>{
    async function run(content,cache_prompt=true){
      const result=await call('/v1/chat/completions',{...body(content),cache_prompt,id_slot});
      const {cache_n:cached,prompt_n:fresh,prompt_ms:ms}=result.timings;
      const scores=result.choices[0].logprobs.content[0].top_logprobs;
      assert.equal(scores.length,5);
      const sample={cached,fresh,ms,scores:identity(scores),memory:workingSet()};
      console.error(JSON.stringify(sample));
      return sample;
    }
    await test(state,run);
  },prefix.length);
  await open(async({call})=>{
    const template=await call('/apply-template',body('Today?'));
    const text=template.prompt;
    const {tokens}=await call('/tokenize',{content:text,add_special:true,parse_special:true});
    const head=text.slice(0,text.lastIndexOf('<|im_start|>user'));
    assert.ok(head.length&&head.length<text.length&&text.startsWith(head+'<|im_start|>user'));
    const {tokens:before}=await call('/tokenize',{content:head,add_special:true,parse_special:true});
    assert.deepEqual(before,tokens.slice(0,before.length));
    prefix=before;
    trial.boundary=prefix.length;
    console.error('template',prefix.length,tokens.length);
  });
  await worker(async(state,run)=>{
    trial.original=await run('Today?');
    trial.save=await state('save');
    assert.ok(trial.save.branches>0&&trial.save.branch_bytes>0);
    trial.divergent=await run('Tomorrow?');
    trial.control=await run('Tomorrow?',false);
    assert.equal(trial.control.cached,0);
    const disabled=await state('save','disabled.bin');
    trial.disabledBranches=disabled.branches;
    assert.equal(disabled.branches,0);
    assert.equal(trial.divergent.scores,trial.control.scores);
    assert.equal(trial.divergent.cached,prefix.length);
  });
  await worker(async(state,run)=>{
    trial.restore=await state('restore');
    assert.equal(trial.restore.branches,trial.save.branches);
    assert.equal(trial.restore.branch_bytes,trial.save.branch_bytes);
    assert.equal(trial.restore.n_read,trial.save.n_written);
    trial.resumed=await run('Tomorrow?');
    assert.equal(trial.resumed.cached,trial.divergent.cached);
    assert.equal(trial.resumed.scores,trial.control.scores);
  });
});
