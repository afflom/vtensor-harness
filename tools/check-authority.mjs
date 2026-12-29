// Compare two independent, equally authorized conversations with identical
// inputs. A fresh random authority is used for each. Only score digests leave.
import assert from 'node:assert/strict';
import {product} from '../src/prism/qwen.mjs';
import {identity} from '../src/prism/intent.mjs';
import {target} from '../src/native/api.mjs';

const origin=new URL(process.argv[2]);
assert.equal(origin.hostname,target.host);
const health=await (await fetch(new URL(target.routes.health,origin))).json();
assert.equal(health.status,'ok');
assert.equal(health.busy,false);
const first={role:'user',content:'Python, what is len([4,4,6,9])? Reply with the digit alone.'};
const next={role:'user',content:'Now convert that list to a set. Length? Digit alone.'};
async function conversation(){
  const headers={'content-type':'application/json',authorization:'Bearer '+crypto.randomUUID()};
  async function chat(messages,expected){
    const started=performance.now();
    const response=await fetch(new URL(target.routes.chat,origin),{method:'POST',headers,
      body:JSON.stringify({model:product.id,temperature:0,messages,logprobs:true,top_logprobs:1})});
    const result=await response.json();
    assert.equal(response.status,200,JSON.stringify(result.error));
    const elapsedMs=performance.now()-started;
    const [choice]=result.choices;
    assert.equal(choice.finish_reason,'stop');
    assert.equal(choice.message.content.trim(),expected);
    assert.ok(choice.logprobs.content.length>0);
    const {cache_n:cached,prompt_n:fresh,predicted_n:generated}=result.timings;
    const sample={answer:choice.message.content,scores:identity(choice.logprobs.content),
      cached,fresh,generated,elapsedMs};
    console.error(JSON.stringify(sample));
    return sample;
  }
  const initial=await chat([first],'4');
  assert.equal(initial.cached,0);
  const continuation=await chat([first,{role:'assistant',content:initial.answer},next],'3');
  return {initial,continuation};
}
const original=await conversation();
const replacement=await conversation();
console.log(JSON.stringify({modelKappa:health.modelKappa,weights:health.weights,
  input:identity([first,next]),original,replacement},null,2));
