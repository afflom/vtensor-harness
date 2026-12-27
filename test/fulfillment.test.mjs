import test from 'node:test';
import assert from 'node:assert/strict';
import {answer,outcomeContract} from '../src/prism/fulfillment.mjs';
import {fulfillment} from '../src/prism/schedule.mjs';
import {agentRequest,sequenceGrants} from '../src/prism/grant.mjs';
import {product} from '../src/prism/qwen.mjs';
import {nativeHost} from '../src/prism/provider.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import proof from '../prism/fulfillment.json' with {type:'json'};

const request={response_format:{type:'json_object'}};
test('the Console relation refuses every unverified commit and matches every local join',()=>{
  const {guest,states,events,uml,modelKappa}=fulfillment;
  assert.equal(modelKappa,graph.facets.desiredState.execution.computation.fulfillment.guest);
  let accepted=0,refused=0;
  for(const [from,s] of Object.entries(states))for(const [event,e] of Object.entries(events)){
    const edge=uml.transitions.find(t=>t.from===from&&t.event===event);
    assert.equal(guest.uml_step(s,e),edge?states[edge.to]:-1);
    if(edge)accepted++;else refused++;
  }
  assert.equal(accepted,19);
  assert.equal(refused,71);
  for(const {executionResult:r} of proof.runs){
    assert.equal(guest.uml_step(r.state,r.event),r.nextState);
    assert.equal(guest.kappa_eval(r.x,r.y),Math.max(r.x,r.y));
    assert.equal(r.kappaEval,guest.kappa_eval(r.x,r.y));
  }
  assert.equal(guest.uml_step(states.Candidate,events.commit),-1);
  assert.equal(guest.uml_step(states.Verified,events.commit),states.Settled);
});

test('a provisional result never truncates a required continuation',()=>{
  const a=answer({scope:'test',candidate:s=>s==='1'||s==='12',verify:(s,_,r)=>s==='12'&&r==='stop'});
  a.append('1');
  assert.equal(a.state,'Candidate');
  assert.throws(()=>a.finish(true),/refused/);
  a.append('2');
  a.complete('stop');
  assert.equal(a.state,'Verified');
  const record=a.finish(true);
  assert.equal(record.state,'Settled');
  assert.equal(record.reopened,1);
  assert.throws(()=>a.append('x'),/refused/);
  const free=answer(outcomeContract({messages:[{content:'Say hello'}]}));
  free.append('hello');
  free.complete('stop');
  assert.equal(free.finish(true).state,'Completed');
});

test('structured output requires the entire object and normal termination',()=>{
  const nested=JSON.stringify({a:['"\\}{',{b:'}'}]});
  for(const split of Array.from({length:nested.length+1},(_,i)=>i)){
    const a=answer(outcomeContract(request));
    a.append(nested.slice(0,split));a.append(nested.slice(split));a.append('\n');
    assert.equal(a.state,'Candidate');
    a.complete('stop');
    assert.ok(a.finish(true).witness);
  }
  for(const [text,reason] of [['{}','length'],['{} {}','stop'],['[]','stop'],['{','stop'],['{}oops','stop']]){
    const a=answer(outcomeContract(request));
    a.append(text);
    assert.throws(()=>a.complete(reason),/Unfulfilled/);
    assert.equal(a.finish(false).state,'Rejected');
  }
  const a=answer(outcomeContract(request));
  a.append('{}');a.append(' more');
  assert.equal(a.state,'Streaming');
  assert.throws(()=>a.complete('stop'));
});

test('a failed answer releases the sequence, leaves no answer witness and emits no prompt text',async t=>{
  const sdk=createTelemetry();
  t.after(()=>sdk.shutdown());
  const host=nativeHost(1);
  const reserve=sequenceGrants(product.root,undefined,host.provider,host);
  const task=agentRequest(product.id,[{role:'user',content:'private'}],request.response_format);
  const run=text=>{
    const g=reserve(task,product.context);
    const op=g.observe(sdk.begin('gen_ai.chat'));
    op.chunk({choices:[{delta:{content:text},finish_reason:'stop'}],
      usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2}});
    return {g,op};
  };
  const failed=run('{"private":false}extra');
  assert.throws(()=>failed.op.end(),/Unfulfilled/);
  assert.equal(failed.g.receipt.fulfillment.state,'Rejected');
  assert.equal(failed.g.receipt.fulfillment.witness,undefined);
  assert.equal(failed.g.receipt.outcome,'error');
  const good=run('{"private":false}');
  good.op.confirm();
  const record=good.op.end();
  assert.equal(record.fulfillment.state,'Settled');
  const {spans}=await sdk.snapshot();
  assert.deepEqual(spans.map(s=>s.attributes['prism.answer.state']),['Rejected','Settled']);
  assert.ok(spans.every(s=>s.attributes['prism.answer.verification.us']>=0));
  assert.doesNotMatch(JSON.stringify(spans),/private/);
});
