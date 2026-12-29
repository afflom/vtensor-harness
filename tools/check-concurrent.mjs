// Destructive to the fixture requests only. Use a dedicated listener so
// other clients cannot influence the active sequence count.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {target} from '../src/native/api.mjs';
import {product} from '../src/prism/qwen.mjs';
import {modelKappa} from '../src/prism/admission.mjs';

const origin=new URL(process.argv[2]);
assert.equal(origin.hostname,target.host);
const route=path=>new URL(path,origin);
const health=async()=>await (await fetch(route(target.routes.health))).json();
const headers={'content-type':'application/json',authorization:'Bearer '+crypto.randomUUID()};
const start=await health();
assert.equal(start.modelKappa,modelKappa);
assert.ok(!start.busy&&!start.queued);
const controller=new AbortController();
const before=performance.now();
const body={model:product.id,stream:true,temperature:0,messages:[{role:'user',
  content:'Calculate the sum of these integers and explain your calculation. '+Array.from({length:start.workers},(_,i)=>i*i).join(', ')}]};
const long=fetch(route(target.routes.chat),{method:'POST',body:JSON.stringify(body),headers,
  signal:controller.signal}).then(async r=>{assert.equal(r.status,200);await r.text();return 'ended';})
  .catch(error=>{if(controller.signal.aborted)return 'cancelled';throw error;});
async function short(previous_response_id){
  const begin=performance.now();
  const r=await fetch(route(target.routes.responses),{method:'POST',headers,
    body:JSON.stringify({model:product.id,temperature:0,stream:true,store:true,previous_response_id,
      input:previous_response_id?'Add one to that number. Reply with just the digit.':'Return only the digit 7.'})});
  assert.equal(r.status,200);
  let data='',firstMs,answer='',id,usage;
  for await(const chunk of r.body.pipeThrough(new TextDecoderStream())){
    data+=chunk;
    const lines=data.split('\n');
    data=lines.pop();
    for(const line of lines)if(line.startsWith('data: ')){
      const item=JSON.parse(line.slice(6));
      if(item.type==='response.failed')throw Error(JSON.stringify(item.response.error));
      if(item.type==='response.output_text.delta'){
        answer+=item.delta;
        if(answer.trim())firstMs??=performance.now()-begin;
      }
      if(item.type==='response.completed')({id,usage}=item.response);
    }
  }
  assert.ok(id&&usage);
  assert.equal(answer.trim(),previous_response_id?'8':'7');
  return {id,answer,firstMs,elapsedMs:performance.now()-begin,usage};
}
try{
  let ready;
  do{await wait(100);ready=await health();}while(!ready.progress);
  const launched=performance.now()-before;
  const pair=Promise.all([short(),short()]);
  const teams=[];
  let peak=0,done=false;
  pair.then(()=>done=true,()=>done=true);
  while(!done){
    const current=await health();
    const grants=current.sequences.map(s=>s.workers);
    assert.ok(grants.every(n=>Number.isSafeInteger(n)&&n>=0));
    assert.ok(grants.reduce((a,b)=>a+b,0)<=current.workers);
    if(JSON.stringify(grants)!==JSON.stringify(teams.at(-1)))teams.push(grants);
    if(current.sequences.length>peak){
      peak=current.sequences.length;
      console.error(JSON.stringify(current.sequences));
    }
    await wait(500);
  }
  const [a,b]=await pair;
  assert.notEqual(a.id,b.id);
  assert.equal(peak,2);
  assert.ok(teams.some(t=>t.length===peak&&t.every(n=>n>0)));
  assert.deepEqual(a.usage,b.usage);
  const still=await health();
  assert.ok(still.busy&&still.progress?.total===ready.progress.total);
  controller.abort();
  const initial=await long;
  assert.equal(initial,'cancelled');
  while((await health()).busy)await wait(100);
  // The primary has discarded its cancelled computation. The only source
  // of an exact prefix is the temporary worker, which has already exited.
  const {id,...successor}=await short(a.id);
  assert.notEqual(id,a.id);
  assert.ok(successor.usage.input_tokens_details.cached_tokens>=a.usage.input_tokens);
  while((await health()).busy)await wait(100);
  console.log(JSON.stringify({modelKappa,weights:product.root,launched,peak,teams,successor,
    connections:3,initial,original:ready.progress,atSecondCompletion:still.progress,
    clients:[a,b].map(({id,...sample})=>sample),separateResponses:true},null,2));
}finally{controller.abort();await long;}
