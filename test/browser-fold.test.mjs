import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {decodeWindow} from '../tools/measure-fresh.mjs';
import {request} from '../tools/browser-fold-contract.mjs';
import ref from '../prism/routed-verification.json' with {type:'json'};
import earlier from '../prism/representation-comparison.json' with {type:'json'};
import proof from '../prism/browser-fold-flow.json' with {type:'json'};
import comparison from '../prism/browser-fold.json' with {type:'json'};
import agreement from '../prism/browser-scores.json' with {type:'json'};

test('SIMD128 consumes both signed IQ3 grids in the original Q8 lane order',()=>{
  const {blocks,orderedPrefixChecks}=JSON.parse(execFileSync('bash',['tools/check-browser-fold.sh']));
  assert.equal(blocks,2 * (2**(8*Uint8Array.BYTES_PER_ELEMENT))**2);
  assert.equal(orderedPrefixChecks,blocks);
});

test('Prism binds both browser workers, their arithmetic, measurements and oracle',()=>{
  const {checkpoint,verification}=proof;
  assert.equal(verification.verified,true);
  assert.deepEqual(verification.contradictions,[]);
  assert.equal(checkpoint.credits,request.initialCredits);
  assert.deepEqual(checkpoint.steps.map(({id,payloadKappa,requires})=>
    ({id,payloadKappa,requires})),request.steps);
  for(const record of [comparison,agreement]){
    assert.equal(record.modelKappa,ref.modelKappa);
    assert.equal(record.weights,ref.weights);
  }
  assert.equal(comparison.artifacts.baseline,ref.wasmSha256);
  assert.equal(comparison.artifacts.recurrent,agreement.wasmSha256);
  const names=Object.keys(comparison.artifacts);
  assert.equal(new Set(Object.values(comparison.artifacts)).size,names.length);
  assert.deepEqual(comparison.trials.map(t=>t.worker),
    ['baseline','compact','recurrent','recurrent','baseline']);
});

test('fresh browser trials settle the complete live traffic and return the same answer',()=>{
  assert.deepEqual(comparison.request,earlier.request);
  assert.equal(comparison.request.cache_prompt,false);
  assert.equal(comparison.text,earlier.text);
  assert.deepEqual(comparison.routed,earlier.routed);
  for(const trial of comparison.trials){
    const {metrics:m,costs:c}=trial;
    assert.deepEqual(trial.postVisible,decodeWindow(trial,ref.cold));
    assert.ok(m.firstMs>0 && m.totalMs>=m.firstMs && m.decodeTokensPerSecond>0);
    assert.equal(m.promptTokens,earlier.candidate.mean.promptTokens);
    assert.equal(m.outputTokens,earlier.candidate.mean.outputTokens);
    assert.equal(c.unconfirmed,0);
    assert.equal(c.poolPressure,0);
    assert.ok(c.poolPeakBytes<=c.poolCapacityBytes);
    assert.equal(c.firstVerifyBytes,c.firstReadBytes);
    assert.equal(c.localBytes,c.firstReadBytes+c.withinReadBytes);
    assert.equal(c.localBytes,c.firstInstallBytes+c.withinInstallBytes);
    assert.equal(c.withinVerifyBytes,0);
    assert.equal(c.withinVisitBytes,c.withinResidentBytes+c.withinReadBytes);
    assert.ok(c.withinResidentBytes>0);
  }
});

test('recurrent worker scores match the sealed native responses on every tested position',()=>{
  const expected={...Object.fromEntries(Object.entries(ref.scenarios).map(([k,v])=>[k,v.scores])),
    reference:ref.reference,trial:ref.control.scores,prefill:ref.coding.native};
  assert.deepEqual(Object.keys(agreement.scores),Object.keys(expected));
  for(const [name,rows] of Object.entries(expected)){
    const {positions,usage,sha256}=agreement.scores[name];
    assert.equal(positions,rows.length);
    assert.equal(usage.cached,ref.scenarios[name]?.cached??0);
    assert.equal(usage.prefill+usage.cached,usage.prompt);
    assert.equal(sha256,createHash('sha256').update(JSON.stringify(rows)).digest('hex'));
  }
});
