// Drive the installed listener. No response cache claims or model-file
// substitution. The only callable operation is implemented in this client.
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {product} from '../src/prism/qwen.mjs';
import {target} from '../src/native/api.mjs';

const origin=new URL(process.argv[2]??'http://'+target.host+':'+target.port);
assert.equal(origin.hostname,target.host);
const route=new URL(target.routes.responses,origin);
const health=await (await fetch(new URL(target.routes.health,origin))).json();
assert.equal(health.status,'ok');
const observations=[];
assert.equal(health.busy,false);
const connected=new Set();
let overlap;
const owner='Bearer '+crypto.randomUUID();
const headers={'content-type':'application/json',authorization:owner};
async function turn(body){
  const started=performance.now();
  const req=request(route,{method:'POST',headers});
  const ready=once(req,'response');
  req.end(JSON.stringify({model:product.id,temperature:0,...body,stream:true}));
  const [response]=await ready;
  assert.equal(response.statusCode,200);
  response.setEncoding('utf8');
  const result={};
  let buffer='',index=0;
  for await(const data of response){
    buffer+=data;
    const lines=buffer.split('\n');
    buffer=lines.pop();
    for(const line of lines){
      if(!line.startsWith('data: '))continue;
      const event=JSON.parse(line.slice('data: '.length));
      assert.equal(event.sequence_number,index++);
      const ms=performance.now()-started;
      if(event.type==='response.created'){
        result.id=event.response.id;
        connected.add(result.id);
        if(connected.size===2){
          const state=await (await fetch(new URL(target.routes.health,origin))).json();
          overlap={sequences:state.sequences.length,queued:state.queued};
        }
      }
      if(event.type==='response.output_text.delta'&&event.delta.trim())result.firstVisibleMs??=ms;
      if(event.type==='response.function_call_arguments.delta')result.firstArgumentMs??=ms;
      if(event.type==='response.reasoning_text.delta')result.firstReasoningMs??=ms;
      if(event.type==='response.failed')throw Error(JSON.stringify(event.response.error));
      if(event.type==='response.completed'){
        assert.equal(result.id,event.response.id);
        result.output=event.response.output;
        const u=event.response.usage;
        result.cached=u.input_tokens_details.cached_tokens;
        result.fresh=u.input_tokens-result.cached;
        result.generated=u.output_tokens;
        result.elapsedMs=ms;
      }
    }
  }
  assert.ok(result.output?.length);
  const {id,output,...timing}=result;
  observations.push({...timing,items:output.map(x=>x.type),answer:output.find(x=>x.type==='message')?.content[0].text});
  return result;
}

const tool={type:'function',name:'byte_length',description:'Return UTF-8 byte length.',strict:true,
  parameters:{type:'object',properties:{text:{type:'string'}},required:['text'],additionalProperties:false}};
const start=performance.now();
const ask=()=>turn({input:'Use byte_length on "café" and report only its integer result.',
  tools:[tool],tool_choice:{type:'function',name:tool.name},store:true});
const [one,other]=await Promise.all([ask(),ask()]);
const proposalsMs=performance.now()-start;
try{
  assert.notEqual(one.id,other.id);
  const proposal=other.output.find(o=>o.type==='function_call');
  assert.equal(proposal.name,tool.name);
  const call=one.output.find(o=>o.type==='function_call');
  assert.equal(call.name,tool.name);
  assert.notEqual(call.call_id,proposal.call_id);
  assert.notEqual(call.id,proposal.id);
  assert.equal(call.arguments,proposal.arguments);
  const wrong=await fetch(route,{method:'POST',headers,body:JSON.stringify({
    model:product.id,previous_response_id:one.id,tools:[tool],
    input:[{type:'function_call_output',call_id:proposal.call_id,output:'unrelated'}]})});
  assert.equal(wrong.status,400);
  assert.equal((await wrong.json()).error.param,'call_id');
  const {text}=JSON.parse(call.arguments);
  assert.equal(text,'café');
  const answer=String(Buffer.byteLength(text));
  const next=await turn({previous_response_id:one.id,tools:[tool],
    input:[{type:'function_call_output',call_id:call.call_id,output:answer}]});
  const roundTripMs=performance.now()-start;
  assert.equal(next.output.find(o=>o.type==='message').content[0].text.trim(),answer);
  console.log(JSON.stringify({modelKappa:health.modelKappa,weights:health.weights,
    replay:false,proposalsMs,overlap,independentCalls:true,crossedCallStatus:wrong.status,roundTripMs,observations},null,2));
}finally{
  for(const {id} of [one,other]){
    const deleted=await fetch(route.href+'/'+id,{method:'DELETE',headers});
    assert.ok(deleted.ok);
  }
}
