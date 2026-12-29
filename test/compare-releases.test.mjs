import {readFileSync} from "node:fs";
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compare} from '../tools/compare-releases.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import trial from '../prism/verification.json' with {type:'json'};
import answer from '../prism/answer-trial.json' with {type:'json'};
import metadata from '../package.json' with {type:'json'};

import receipt from '../prism/muse/comparison.json' with {type:'json'};
import costs from '../prism/muse/residency.json' with {type:'json'};
import {identity} from '../src/prism/intent.mjs';

const base={version:metadata.version,model:graph.modelKappa,trial,answer};

test('release comparison reports fresh work and excludes unlike requests or score traces',()=>{
  const other=structuredClone(base);
  const full=compare(base,other);
  assert.match(full,/Chromium coding/);
  assert.match(full,/Linux generation/);
  assert.match(full,/Linux pipeline/);
  other.trial.coding.prompt.reverse();
  other.trial.control.scores[0][0]++;
  other.trial.control.browserScores=structuredClone(other.trial.control.scores);
  const partial=compare(base,other);
  assert.doesNotMatch(partial,/Chromium coding|Linux generation/);
  assert.match(partial,/Linux pipeline/);
  other.answer.task={};
  assert.throws(()=>compare(base,other),/No comparable observations/);
});

test('release comparison rejects mixed builds, cached prompt work and differing checkpoint identities',()=>{
  for(const mutate of [
    r=>r.answer.executableSha256+='x',
    r=>r.trial.modelKappa+='x',
    r=>r.trial.control.browser.cache_n++,
    r=>r.trial.coding.usage.cached++,
    r=>r.answer.runs[0].reused=true,
    r=>r.trial.weights=r.answer.weights='other',
    r=>r.trial.coding.browser.pop()
  ]){
    const other=structuredClone(base);
    mutate(other);
    assert.throws(()=>compare(base,other));
  }
});

test('graph trials use matching receipts, interval times and cumulative placement',()=>{
  const one={...base,graphs:new Map([['Dense',{receipt,costs}]])};
  const other=structuredClone(one), b=other.graphs.get('Dense');
  assert.match(compare(one,other),/Identical existing measurements omitted/);
  b.costs.steps[0].ms++;
  const report=compare(one,other);
  const seconds=costs.steps.reduce((s,x)=>s+x.ms,0)/1000;
  assert.ok(report.includes('elapsed (s) | '+seconds.toFixed(2)+' |'));
  assert.ok(report.includes('placement (s) | '+(costs.steps.at(-1).poolPlanMicros/1e6).toFixed(2)+' |'));
  assert.doesNotMatch(compare(base,other),/Separate graph checks/);
  b.costs.scope+='changed';
  assert.doesNotMatch(compare(one,other),/Separate graph checks/);
  b.costs.scope=costs.scope;
  b.receipt.steps.pop();
  assert.throws(()=>compare(one,other),/Unrelated trajectory/);
  b.costs.comparison=identity(b.receipt);
  assert.throws(()=>compare(one,other));
  b.costs.steps.pop();
  assert.doesNotMatch(compare(one,other),/Separate graph checks/);
});

test('compare a concurrent group only with identical peer inputs, ranks and numerical grants',async()=>{
  const {default:teams}=await import('../prism/teams.json',{with:{type:'json'}});
  const prior={...base,teams}, candidate=structuredClone(prior);
  const pattern=/Linux concurrency/;
  assert.doesNotMatch(compare(prior,candidate),pattern);
  candidate.teams.overlap[0].elapsedMs++;
  assert.match(compare(prior,candidate),pattern);
  candidate.teams.maximum++;
  assert.doesNotMatch(compare(prior,candidate),pattern);
  candidate.teams.maximum--;
  candidate.teams.isolated.at(-1).input+='x';
  assert.throws(()=>compare(prior,candidate));
  candidate.teams.overlap.at(-1).input+='x';
  assert.doesNotMatch(compare(prior,candidate),pattern);
  candidate.teams.overlap[0].timings.cache_n++;
  assert.throws(()=>compare(prior,candidate));
});

test('a first-turn branch comparison separates saved work and refuses stale evidence',async()=>{
  const {default:prefill}=await import('../prism/prefill.json',{with:{type:'json'}});
  const {default:worker}=await import('../prism/worker-restart.json',{with:{type:'json'}});
  const current={...base,worker,prefill};
  const other=structuredClone(current);
  other.prefill.divergent.ms++;
  assert.match(compare(current,other),/Changed turn evaluated positions/);
  other.prefill.original.scores+='x';
  assert.doesNotMatch(compare(current,other),/Changed turn evaluated positions/);
  other.prefill.resumed.scores+='x';
  assert.throws(()=>compare(current,other));
  const stale=structuredClone(current);
  stale.prefill.runtime+='x';
  assert.throws(()=>compare(current,stale));
});

test('paired proposals require both application identities, matching work and separate call authority',()=>{
  const proposals=JSON.parse(readFileSync('prism/tool-sharing.json'));
  const left=structuredClone(base),right=structuredClone(base);
  right.proposals=proposals;
  assert.doesNotMatch(compare(left,right),/Concurrent function requests/);
  left.model=left.trial.modelKappa=left.answer.modelKappa=left.answer.runs[0].modelKappa=proposals.control.modelKappa;
  assert.match(compare(left,right),/Concurrent function requests/);
  proposals.candidate.observations[0].cached++;
  assert.throws(()=>compare(left,right));
  proposals.candidate.observations[0].cached--;
  proposals.candidate.independentCalls=false;
  assert.throws(()=>compare(left,right));
});
