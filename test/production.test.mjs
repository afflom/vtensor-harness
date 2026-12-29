import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assess} from '../tools/opencode-report.mjs';
import {next,limit} from '../tools/flow-parts.mjs';
import {requests} from '../tools/leaf-contract.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import proof from '../prism/production-flow.json' with {type:'json'};
import paired from '../prism/paired-verification.json' with {type:'json'};
import routedBuild from '../prism/routed-verification.json' with {type:'json'};
import current from '../prism/verification.json' with {type:'json'};
import evidence from '../prism/production-comparison.json' with {type:'json'};
import answer from '../prism/answer-trial.json' with {type:'json'};
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import runtimeTrial from '../prism/opencode-runtime.json' with {type:'json'};
import untitled from '../prism/opencode.json' with {type:'json'};
import agent from '../prism/opencode-titled.json' with {type:'json'};
import baseline from '../prism/package-comparison.json' with {type:'json'};

test('Prism binds the complete packaged worker and public API observations',()=>{
  const receipts=[...proof.prior,proof];
  const bound=limit(proof.capacity);
  assert.equal(next(requests.production,receipts,bound),null);
  assert.ok(next(requests.production,proof.prior,bound));
  assert.throws(()=>next(requests.production,receipts.toReversed(),bound));
  const changed=structuredClone(requests.production);
  const consumer=changed.steps.findLast(s=>s.requires.includes('paired-workers'));
  consumer.requires=consumer.requires.filter(id=>id!=='paired-workers');
  assert.throws(()=>next(changed,receipts,bound));
  const shared=JSON.parse(readFileSync('prism/tool-sharing.json'));
  const {toolRoundTrip,pagesControl}=JSON.parse(readFileSync('prism/protocol-checks.json'));
  assert.equal(pagesControl.modelKappa,shared.control.modelKappa);
  assert.equal(pagesControl.weights,shared.control.weights);
  assert.equal(pagesControl.driver,kappa(readFileSync('tools/check-chat.mjs')));
  assert.ok(pagesControl.downloadOrigin.downloadAndStartMs>0&&pagesControl.readyMs>0);
  assert.notEqual(pagesControl.downloadOrigin.release,pagesControl.release);
  const pair=JSON.parse(readFileSync('prism/worker-pair.json'));
  const arms=[shared.control.modelKappa,graph.modelKappa];
  assert.deepEqual(pair.map(r=>r.trial.modelKappa),[...arms,...arms.reverse()]);
  const recorded=JSON.parse(readFileSync('prism/ordered-row-trial.json'));
  for(const {trial,process:cost} of pair){
    const control=trial.modelKappa===graph.modelKappa?recorded.candidate:recorded.reference;
    for(const field of ['weights','runtime','fresh','request','scores','first','expected'])
      assert.equal(trial[field],control[field],field);
    assert.equal(trial.cached,0);
    assert.equal(trial.correctFirst,true);
    assert.ok(trial.elapsedMs>0&&cost.elapsedNs>=trial.elapsedMs*1e6);
    assert.ok(cost.userSeconds>0&&cost.maxRssKiB>0);
    assert.ok(Object.values(cost).every(n=>Number.isFinite(n)&&n>=0));
  }
  const panels=JSON.parse(readFileSync('prism/panel-trial.json'));
  assert.equal(panels.backend,graph.facets.desiredState.execution.schedule.routed.backend);
  assert.equal(panels.driver,kappa(readFileSync('native/check-panels.rs')));
  assert.equal(panels.reducer,kappa(readFileSync('native/panels.rs')));
  assert.deepEqual(panels.order,['slot','block','block','slot']);
  for(const name of ['Q4_K','Q5_K','Q6_K','Q8_0','IQ4_NL']){
    const runs=panels.cases.filter(r=>r.codec===name);
    assert.ok(runs.some(r=>r.positions===1)&&runs.some(r=>r.positions>1));
    for(const r of runs){
      assert.equal(r.wallNs.length,panels.order.length);
      assert.ok(r.wallNs.every(ns=>Number.isSafeInteger(ns)&&ns>0));
    }
  }
  const [initial,follow]=pagesControl.turns;
  assert.equal(initial.reused,0);
  assert.ok(follow.reused>0&&follow.contextUsed>initial.contextUsed);
  for(const turn of pagesControl.turns){
    assert.ok(turn.firstVisibleMs>0&&turn.firstVisibleMs<=turn.elapsedMs);
    assert.equal(turn.contextUsed,turn.reused+turn.prefill+turn.generated);
  }
  assert.deepEqual(toolRoundTrip,shared.candidate);
  assert.equal(toolRoundTrip.modelKappa,graph.modelKappa);
  const {runtime,execution:{schedule:{routed}}}=graph.facets.desiredState;
  assert.notEqual(runtime.native.providerSha256,routed.paired.providerSha256);
  assert.notEqual(runtime.patchKappa,routed.paired.patchKappa);
  assert.equal(paired.modelKappa,routed.paired.modelKappa);
  assert.equal(current.modelKappa,graph.modelKappa);
  assert.equal(routedBuild.modelKappa,routed.delivery.control);
  assert.notEqual(current.executableSha256,routedBuild.executableSha256);
  assert.deepEqual(current.coding.native,routedBuild.coding.native);
  assert.deepEqual(current.coding.browser,routedBuild.coding.browser);
  assert.deepEqual(current.control.scores,routedBuild.control.scores);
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

test('the release records actual contraction decisions and independent numerical witnesses',()=>{
  const {execution:c,control,workerSha256}=current;
  assert.match(workerSha256,/^[0-9a-f]{64}$/);
  assert.deepEqual(control.browserScores,control.scores);
  assert.ok(c.observations>=c.scored && c.scored>0);
  assert.ok(c.rankOffers>=c.rankPublishes && c.rankPublishes>=0);
  assert.equal(c.rankIncomplete,0);
  assert.equal(c.rankHits>0,c.rankReads>0);
  assert.equal(c.rankHits>0,c.rankSourceBytesAvoided>0);
  assert.ok(c.poolLiveBytes<=c.poolReservedBytes && c.poolReservedBytes<=c.poolCapacityBytes);
  assert.ok(c.rankSourceBytesAvoided<=c.gatheredBytes);
  const gate=JSON.parse(readFileSync('package.json')).scripts['prism:check'];
  for(const step of ['tools/prove-ranks.sh','test/transform.test.mjs','test/muse.test.mjs','test/demand.test.mjs','test/rank-views.test.mjs'])
    assert.ok(gate.includes(step));
  assert.match(readFileSync('pages/build.sh','utf8'),/tools\/check-rank-rows\.sh/);
});

test('original routed and paired executables agree through their public APIs with cold prompts in both orders',()=>{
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
      const pkg=t.arm==='control'?paired:routedBuild;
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

test('standalone OpenCode on the original routed build received a fresh answer and a causally dependent second answer',()=>{
  assert.equal(untitled.title,undefined);
  assert.ok(agent.title.trim());
  assert.deepEqual(untitled.turns.map(t=>t.prompt),agent.turns.map(t=>t.prompt));
  assert.deepEqual(assess(untitled),{format:['json','json'],jsonOnly:true,extraCalls:1});
  assert.deepEqual(assess(agent),{format:['markdown','json'],jsonOnly:false,extraCalls:0});
  assert.throws(()=>JSON.parse(agent.turns[0].text),SyntaxError);
  assert.equal(agent.usage.length,agent.turns.length);
  assert.equal(untitled.usage.length,untitled.turns.length+1);
  for(const run of [untitled,agent]) {
    assert.equal(run.modelKappa,routedBuild.modelKappa);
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

test('the separate admission trial accounts for every OpenCode input and visible output',()=>{
  assert.notEqual(runtimeTrial.modelKappa,current.modelKappa);
  assert.notEqual(runtimeTrial.modelKappa,routedBuild.modelKappa);
  assert.equal(runtimeTrial.weights,current.weights);
  assert.deepEqual(assess(runtimeTrial),{format:['json','json'],jsonOnly:true,extraCalls:0});
  assert.equal(runtimeTrial.usage[0].cached,0);
  assert.ok(runtimeTrial.usage[1].cached>0);
  for(const u of runtimeTrial.usage)assert.equal(u.prefill+u.cached,u.prompt);
});

test('the packaged agent verifies the full JSON result and replays only the matching receipt',()=>{
  const [fresh,replay]=answer.runs;
  assert.equal(answer.modelKappa,current.modelKappa);
  assert.equal(answer.weights,current.weights);
  assert.equal(answer.executableSha256,current.executableSha256);
  assert.equal(fresh.reused,false);
  assert.equal(fresh.usage.cached,0);
  assert.ok(fresh.work.generated>0 && fresh.work.prefill===fresh.usage.prompt);
  assert.deepEqual(JSON.parse(fresh.content),{n:5});
  const {scope,modelKappa,state,witness}=fresh.fulfillment;
  assert.equal(scope,answer.task.response_format.type);
  assert.equal(modelKappa,graph.facets.desiredState.execution.computation.fulfillment.guest);
  assert.equal(state,'Settled');
  assert.equal(witness,identity({scope,text:fresh.content,reason:'stop'}));
  assert.ok(fresh.elapsedMs>0 && replay.elapsedMs>=fresh.elapsedMs);
  assert.deepEqual(replay,{...fresh,id:'again',elapsedMs:replay.elapsedMs,reused:true,work:{prefill:0,generated:0}});
});

test('direct matrix fills and packaged predictions refer to the same checkpoint trajectory',()=>{
  const get=file=>JSON.parse(readFileSync('prism/'+file+'.json'));
  const trial=get('trunk-comparison'),observed=get('trunk-residency'),native=get('trunk-native');
  const key=identity(trial);
  const dot=get('dot-profile'),encoded=get('encoded-comparison');
  assert.deepEqual(encoded.semantics.libraries,dot.libraries);
  assert.deepEqual(encoded.steps.map(({input,token,scores})=>({input,token,scores})),
    dot.encoded.map(({input,token,scores})=>({input,token,scores})));
  assert.equal(dot.comparison,key);
  const reference=get('dot-native');
  assert.equal(dot.serving,identity(reference));
  assert.equal(get('queue-dot').serving,identity(native));
  assert.deepEqual(reference.rows,native.rows);
  assert.equal(reference.weights,native.weights);
  assert.equal(reference.comparison,native.comparison);
  assert.deepEqual(dot.roundtrip.map(x=>x.input),trial.steps.map(x=>x.input));
  assert.deepEqual(dot.encoded.map(x=>x.input),trial.steps.map(x=>x.input));
  for(const name of ['ggml-base','ggml-cpu'])assert.match(dot.libraries[name],/^blake3:[0-9a-f]{64}$/);
  assert.equal(native.comparison,key);
  assert.equal(observed.comparison,key);
  assert.equal(native.executableSha256,current.executableSha256);
  assert.equal(native.modelKappa,current.modelKappa);
  assert.equal(native.weights,current.weights);
  assert.equal(observed.steps.length,trial.steps.length);
  assert.equal(native.rows.length,trial.steps.length);
  const first=observed.steps[0];
  assert.equal(first.avoidedBytes,0);
  assert.equal(first.reused,0);
  for(const [i,{input,token}] of trial.steps.entries()){
    const row=native.rows[i],s=observed.steps[i];
    assert.equal(row.input,input);
    assert.equal(row.coefficient,token);
    assert.ok(Number.isSafeInteger(row.native)&&Number.isFinite(row.logprob));
    assert.equal(row.agree,row.native===token);
    // These are observed top choices for this trajectory, never evidence
    // for substituting a different numerical profile in serving.
    assert.equal(dot.encoded[i].token,row.native);
    assert.equal(dot.roundtrip[i].token,token);
    for(const sample of [dot.roundtrip[i],dot.encoded[i]]){
      assert.match(sample.scores,/^blake3:[0-9a-f]{64}$/);
      assert.ok(Number.isFinite(sample.logprob)&&sample.logprob<=0);
    }
    assert.equal(s.token,token);
    assert.equal(s.stagedBytes,0);
    assert.ok(s.directBytes>0&&s.directBytes<=s.bytes);
    assert.equal(s.bytes+s.avoidedBytes,(i+1)*first.bytes);
    assert.equal(s.reused+s.reads,(i+1)*first.reads);
    assert.equal(s.products,(i+1)*first.products);
  }
});
