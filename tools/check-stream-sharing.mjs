// Observe a live Chat request before attaching a second delivery contract.
// No prompt cache claim and no generated result from a prior request.
import assert from 'node:assert/strict';
import {target} from '../src/native/api.mjs';
import {modelKappa} from '../src/prism/admission.mjs';
import {product} from '../src/prism/qwen.mjs';

const origin=new URL(process.argv[2]);
assert.equal(origin.hostname,target.host);
const health=async()=> (await fetch(new URL(target.routes.health,origin))).json();
const initial=await health();
assert.equal(initial.modelKappa,modelKappa);
assert.ok(!initial.busy && !initial.queued);
const headers={'content-type':'application/json',authorization:'Bearer '+crypto.randomUUID()};
const prompt='What is 31 minus 13? Respond with just the number.';
const input={model:product.id,temperature:0,stream:true};
const began=performance.now(),elapsed=()=>performance.now()-began;
const push=(path,fields)=>fetch(new URL(path,origin),{
  method:'POST',headers,body:JSON.stringify({...input,...fields})
});
async function* events(response){
  assert.equal(response.status,200);
  let buffer='';
  for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
    const lines=(buffer+chunk).split('\n');
    buffer=lines.pop();
    for(const line of lines){
      if(line.startsWith('data: ')&&line!=='data: [DONE]')yield JSON.parse(line.slice(6));
    }
  }
}
const first=await push(target.routes.chat,{messages:[{role:'user',content:prompt}]});
const feed=events(first);
const {value:begin}=await feed.next();
assert.ok(begin.prompt_progress&&begin.prompt_progress.cache===0);
const observedMs=elapsed();
const second=await push(target.routes.responses,{input:prompt});
const during=await health();
assert.equal(during.sequences.length,1);
assert.equal(during.queued,0);
let visibleMs,reply='',chat='',counts,usage;
await Promise.all([
  (async()=>{for await(const f of feed){
    chat+=f.choices[0]?.delta?.content??'';
    if(f.usage)counts=f.usage;
  }})(),
  (async()=>{for await(const item of events(second)){
    if(item.type==='response.output_text.delta'){
      if(item.delta.trim())visibleMs??=elapsed();
      reply+=item.delta;
    }
    if(item.type==='response.completed')usage=item.response.usage;
    assert.notEqual(item.type,'response.failed');
  }})()
]);
assert.equal(chat.trim(),'18');
assert.equal(chat,reply);
assert.equal(counts.prompt_tokens,usage.input_tokens);
assert.equal(counts.completion_tokens,usage.output_tokens);
assert.equal(usage.input_tokens_details.cached_tokens,0);
assert.equal(counts.prompt_tokens_details.cached_tokens,0);
assert.ok(visibleMs>=observedMs);
console.log(JSON.stringify({modelKappa,observedMs,visibleMs,totalMs:elapsed(),answer:reply,input:usage.input_tokens,
  generated:usage.output_tokens,sequences:during.sequences.length,queued:during.queued},null,2));
