import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assess} from '../tools/opencode-report.mjs';
import {requests} from '../tools/leaf-contract.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import proof from '../prism/production-flow.json' with {type:'json'};
import paired from '../prism/paired-verification.json' with {type:'json'};
import current from '../prism/verification.json' with {type:'json'};
import evidence from '../prism/production-comparison.json' with {type:'json'};
import untitled from '../prism/opencode.json' with {type:'json'};
import agent from '../prism/opencode-titled.json' with {type:'json'};
import baseline from '../prism/package-comparison.json' with {type:'json'};

test('Prism binds the complete packaged worker and public API observations',()=>{
  const {checkpoint,verification}=proof;
  assert.equal(verification.verified,true);
  assert.deepEqual(verification.contradictions,[]);
  assert.equal(checkpoint.credits,requests.production.initialCredits);
  assert.deepEqual(checkpoint.steps.map(({id,payloadKappa,requires})=>({id,payloadKappa,requires})),requests.production.steps);
  const {runtime,execution:{schedule:{routed}}}=graph.facets.desiredState;
  assert.notEqual(runtime.native.providerSha256,routed.paired.providerSha256);
  assert.notEqual(runtime.patchKappa,routed.paired.patchKappa);
  assert.equal(paired.modelKappa,routed.paired.modelKappa);
  assert.equal(current.modelKappa,graph.modelKappa);
  assert.match(readFileSync('native/build.sh','utf8'),/^bash native\/assemble.sh$/m);
  assert.equal(current.projections[0].counts.prepared,0);
  assert.equal(current.projections[0].counts.hits,0);
  // Mixed graphs can end with single-position projections. Even if all
  // of those hit, the other hits must be in the prompt itself.
  const cold=current.projections[0].counts;
  assert.equal(cold.promptProjections,0);
  const fanout=cold.references/cold.projections;
  assert.ok(Number.isInteger(fanout) && fanout>0);
  assert.ok(current.projections.some(({counts:c})=>c.promptProjections>0 &&
    c.hits>(c.projections-c.promptProjections)*fanout && c.promptPublications>0));
  for(const {counts:c,memory:m} of current.projections){
    assert.equal(c.plans+c.plansReused,c.projections);
    assert.equal(c.plansReused*routed.consumers.length,c.projections);
    assert.equal(c.direct+c.indexed+c.prepared+c.hits,c.references);
    assert.ok(m.liveBytes<=m.peakPayloadBytes && m.peakPayloadBytes<=m.grantBytes);
  }
  assert.ok(current.projections.some(p=>p.counts.hits && !p.counts.promptProjections));
});

test('new and previous executables agree through their public APIs with cold prompts in both orders',()=>{
  const {requests:inputs,trials}=evidence;
  assert.equal(evidence.weights,current.weights);
  assert.deepEqual(inputs[0],baseline.request);
  assert.notDeepEqual(inputs[0].messages,inputs[1].messages);
  assert.deepEqual(trials.map(x=>[x.index,x.arm]),[[0,'control'],[0,'candidate'],[1,'candidate'],[1,'control']]);
  assert.equal(trials[0].scoreKappa,baseline.trials[0].scoreKappa);
  for (const [index,input] of inputs.entries()) {
    assert.ok(input.stream && input.logprobs && input.top_logprobs>0);
    assert.equal(input.cache_prompt,false);
    const pair=trials.filter(t=>t.index===index);
    for(const t of pair){
      const pkg=t.arm==='control'?paired:current;
      assert.equal(t.modelKappa,pkg.modelKappa);
      assert.equal(t.executableSha256,pkg.executableSha256);
      assert.ok(t.text.trim() && t.scoredTokens>0);
      for(const key of ['text','scoredTokens','scoreKappa']) assert.equal(t[key],pair[0][key]);
      const m=t.metrics;
      for(const key of ['promptTokens','outputTokens']) assert.equal(m[key],pair[0].metrics[key]);
      assert.ok(m.firstMs>0 && m.totalMs>=m.firstMs && m.decodeTokensPerSecond>0);
      assert.ok(m.diskBytesPerDecode>=0 && m.cpuSecondsPerDecode>0);
    }
  }
});

test('standalone OpenCode receives a fresh answer and a causally dependent second answer',()=>{
  assert.equal(untitled.title,undefined);
  assert.ok(agent.title.trim());
  assert.deepEqual(untitled.turns.map(t=>t.prompt),agent.turns.map(t=>t.prompt));
  assert.deepEqual(assess(untitled),{format:['json','json'],jsonOnly:true,extraCalls:1});
  assert.deepEqual(assess(agent),{format:['markdown','json'],jsonOnly:false,extraCalls:0});
  assert.throws(()=>JSON.parse(agent.turns[0].text),SyntaxError);
  assert.equal(agent.usage.length,agent.turns.length);
  assert.equal(untitled.usage.length,untitled.turns.length+1);
  for(const run of [untitled,agent]) {
    assert.equal(run.modelKappa,current.modelKappa);
    assert.equal(run.weights,current.weights);
    assert.ok(run.turns.every(t=>t.totalMs>=t.firstMs && t.firstMs>0));
    assert.ok(run.usage.slice(0,-1).every(u=>u.cached===0));
    assert.ok(run.usage.at(-1).cached>0 && run.usage.at(-1).prefill>0);
    for(const u of run.usage){
      assert.equal(u.outcome,'ok');
      assert.equal(u.prompt,u.prefill+u.cached);
      assert.ok(u.output>0 && u.firstVisibleSeconds>0);
    }
  }
});
