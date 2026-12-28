// Alternate branches in one live context and compare to a fresh evaluation.
// The client asks for a single score position. The service sets no generation cap.
import assert from 'node:assert/strict';
import {address,modelKappa} from '../src/prism/admission.mjs';
import {product} from '../src/prism/qwen.mjs';
import {target} from '../src/native/api.mjs';

const origin=new URL(process.argv[2]);
assert.equal(origin.hostname,target.host);
const health=await (await fetch(new URL(target.routes.health,origin))).json();
assert.equal(health.modelKappa,modelKappa);
const turns=[];
async function sample(content,cache_prompt=true){
  const start=performance.now();
  const request={model:product.id,temperature:0,logprobs:true,top_logprobs:1,max_completion_tokens:1,
    messages:[{role:'user',content}],cache_prompt};
  const result=await (await fetch(new URL(target.routes.chat,origin),{method:'POST',
    headers:{'content-type':'application/json'},body:JSON.stringify(request)})).json();
  const ms=performance.now()-start;
  assert.ok(!result.error,JSON.stringify(result.error));
  const {cache_n:cached,prompt_n:fresh,prompt_ms:prefill,predicted_ms:decode}=result.timings;
  const choice=result.choices[0];
  assert.ok(choice.logprobs?.content?.length);
  const row={input:address(request.messages),snapshot:cache_prompt,cached,fresh,prefill,decode,ms,
    visible:choice.message.content,score:address(choice.logprobs)};
  turns.push(row);
  console.error(JSON.stringify(row));
  return row;
}
const question='What is 3 + 4? Only the digit.';
await sample('What is 5 + 2? Only the digit.');
await sample('What is 2 + 6? Only the digit.');
const reused=await sample(question);
const fresh=await sample(question,false);
assert.equal(fresh.cached,0);
assert.ok(reused.cached>0&&reused.fresh>0);
assert.equal(reused.cached+reused.fresh,fresh.fresh);
assert.equal(reused.score,fresh.score);
assert.equal(reused.visible,fresh.visible);
console.log(JSON.stringify({modelKappa,weights:product.root,turns},null,2));
