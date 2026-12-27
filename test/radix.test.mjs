import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import reference from '../prism/packed-comparison.json' with {type:'json'};
import evidence from '../prism/radix-comparison.json' with {type:'json'};
import proof from '../prism/radix-flow.json' with {type:'json'};
import {requests} from '../tools/leaf-contract.mjs';

test('the recurrent transition separates shared input factors from ordered state and score dependencies',()=>{
  for(const [file,id] of Object.entries(evidence.sources))
    assert.equal(kappa(readFileSync(file)),id,file);
  const {checkpoint,verification}=proof;
  assert.equal(verification.verified,true);
  assert.deepEqual(verification.contradictions,[]);
  assert.equal(checkpoint.credits,requests.radix.initialCredits);
  assert.deepEqual(checkpoint.steps.map(({id,payloadKappa,requires})=>({id,payloadKappa,requires})),requests.radix.steps);
  const needs=id=>checkpoint.steps.find(step=>step.id===id).requires;
  assert.deepEqual(needs('correction'),['keys','decay']);
  assert.deepEqual(needs('scores'),['queries','transition']);
  assert.deepEqual(needs('weighted'),['experts','coefficient']);
  assert.deepEqual(needs('priced'),['price','worker']);
});

test('signed bins agree with the raw and projected reference, including carry boundaries and replay',
  {skip:process.arch!=='x64'||process.platform!=='linux'},()=>{
  const result=JSON.parse(execFileSync('bash',['tools/check-radix.sh'],{encoding:'utf8'}));
  assert.ok(result.randomContractions>0 && result.stateAndScoreWords>0);
  for(const [name,count] of Object.entries(result))assert.equal(evidence.checked[name],count);
});

test('uncached trials preserve complete gate/up plans and account for every routed input in both phases',()=>{
  for(const key of ['weights','modelKappa','request','scoreKappa','promptTokens','outputTokens'])
    assert.deepEqual(evidence[key],reference[key]);
  const base=reference.trials.find(t=>t.series==='residency' && t.arm==='packed');
  const {trials}=evidence;
  assert.equal(evidence.request.cache_prompt,false);
  for(const series of ['arithmetic','service']) {
    const group=trials.filter(t=>t.series===series);
    assert.deepEqual(group.map(t=>t.arm),['reference','radix','radix','reference']);
    assert.equal(group[1].backend,group[2].backend);
  }
  assert.equal(new Set(trials.map(t=>t.backend)).size,3);
  for(const t of trials) {
    assert.equal(t.arm==='reference',t.backend===base.backend);
    assert.ok(t.totalMs>t.firstMs && t.firstMs>0);
    assert.equal(t.stepsPerSecond,(evidence.outputTokens-1)*1000/(t.totalMs-t.firstMs));
    assert.equal(t.prompt.graphs,1);
    assert.equal(t.prompt.counts.references,base.promptReferences);
    assert.equal(t.prompt.counts.plansReused,base.promptPlansReused);
    assert.equal(t.prompt.counts.operandsReused,base.promptOperandsReused);
    assert.equal(t.prompt.counts.hits+t.prompt.counts.prepared,0);
    assert.ok(t.prompt.counts.promptProjections>0);
    assert.equal(t.decode.counts.promptProjections,0);
    assert.equal(t.decode.graphs,evidence.outputTokens-1);
    assert.equal(t.decode.counts.references,base.decodeReferences);
    assert.ok(t.decode.counts.hits>0 && t.decode.borrowedBytes>0);
    assert.equal(t.steps.length,t.decode.graphs);
    const at=name=>evidence.columns.indexOf(name);
    const sum=name=>t.steps.reduce((n,s)=>n+s[at(name)],0);
    for(const step of t.steps) {
      assert.equal(step.length,evidence.columns.length);
      assert.ok(step.every(x=>Number.isSafeInteger(x)&&x>=0));
      assert.ok(step[at('liveBytes')]<=step[at('grantBytes')]);
    }
    assert.equal(sum('readBytes'),t.decode.readBytes);
    assert.equal(sum('routedNs'),t.decode.workNs.routed);
    assert.equal(sum('restorationNs'),t.decode.restorationNs);
    for(const key of ['hits','prepared','retired']) assert.equal(sum(key),t.decode.counts[key]);
    for(const phase of [t.prompt,t.decode]) {
      const {counts:c,workNs:w}=phase;
      assert.equal(c.plans+c.plansReused,c.projections);
      assert.equal(c.direct+c.indexed+c.prepared+c.hits,c.references);
      assert.ok(w.recurrent>0 && w.activation>0 && w.routed>0);
      assert.ok(phase.minSpareBytes>=0 && phase.readBytes>=0);
    }
  }
});
