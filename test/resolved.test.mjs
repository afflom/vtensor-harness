import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {requests} from '../tools/leaf-contract.mjs';
import flow from '../prism/resolved-flow.json' with {type:'json'};
import evidence from '../prism/resolved-comparison.json' with {type:'json'};
import prior from '../prism/projection-io.json' with {type:'json'};
import baseline from '../prism/package-comparison.json' with {type:'json'};
import fixture from '../prism/representation-comparison.json' with {type:'json'};
import product from '../prism/qwen.json' with {type:'json'};

test('resolved projections bind the reviewed source, flow and activation agreement',()=>{
  const {checkpoint,verification}=flow;
  assert.equal(verification.verified,true);
  assert.deepEqual(verification.contradictions,[]);
  assert.equal(checkpoint.credits,requests.resolved.initialCredits);
  assert.deepEqual(checkpoint.steps.map(({id,payloadKappa,requires})=>({id,payloadKappa,requires})),
    requests.resolved.steps);
  for(const [file,digest] of Object.entries(evidence.sources))
    assert.equal(kappa(readFileSync(file)),digest,file);
  const {words,timings}=evidence.activation;
  // All finite high words, both signs and profiles, four neighboring lanes.
  const lanes=16/Float32Array.BYTES_PER_ELEMENT;
  assert.equal(words,2*255*128*2*lanes);
  assert.deepEqual(timings.map(t=>t.resolved),[false,true,true,false]);
  assert.ok(timings.every(t=>t.ns>0 && t.vectors===timings[0].vectors && t.vectors>0));
});

test('prompt and generation resolve one gate/up plan and distinct transformed down inputs',()=>{
  const {trials,promptTokens,outputTokens}=evidence;
  assert.equal(evidence.modelKappa,prior.modelKappa);
  assert.equal(evidence.weights,prior.weights);
  assert.deepEqual(evidence.request,prior.request);
  assert.equal(evidence.request.cache_prompt,false);
  assert.equal(evidence.scoreKappa,baseline.trials[0].scoreKappa);
  assert.equal(promptTokens,baseline.trials[0].metrics.promptTokens);
  assert.equal(outputTokens,baseline.trials[0].metrics.outputTokens);
  const {tensors}=fixture.routed;
  const experts=product.geometry.expert_used_count;
  const layers=tensors/3;
  const original=trials.find(t=>t.arm==='candidate').prompt;
  for(const series of ['serial','demand','corrected']){
    const rows=trials.filter(t=>t.experiment===series);
    const order=rows.map(t=>t.arm);
    assert.deepEqual(order,order.toReversed());
    const resolved=rows.filter(t=>t.arm==='resolved');
    assert.ok(resolved.length>=2);
    assert.equal(new Set(resolved.map(t=>t.backend)).size,1);
    for(const t of rows){
      assert.ok(t.totalMs>t.firstMs && t.firstMs>0);
      assert.equal(t.decodePerSecond,(outputTokens-1)*1000/(t.totalMs-t.firstMs));
      assert.equal(t.prompt.graphs,1);
      assert.equal(t.decode.graphs,outputTokens-1);
      for(const p of [t.prompt,t.decode]){
        assert.ok(p.readBytes>=0 && p.majorFaults>=0 && p.routedNs>0 && p.activationNs>0);
      }
      if(t.arm!=='resolved'){
        assert.equal(t.backend,prior.trials.find(c=>c.arm===t.arm).backend);
        continue;
      }
      assert.ok(!prior.trials.some(p=>p.backend===t.backend));
      assert.equal(t.prompt.references,original.references*3/2);
      assert.equal(t.prompt.hits,0);
      assert.equal(t.prompt.prepared,0);
      assert.equal(t.decode.references,tensors*experts*t.decode.graphs);
      assert.ok(t.decode.hits>0 && t.decode.prepared>0 && t.decode.borrowedSourceBytes>0);
      assert.ok(t.minimumGrantBytes>0 && t.minSpareBytes>=0);
      assert.ok(t.peakPayloadBytes>=t.finalLiveBytes && t.finalLiveBytes>0);
      for(const p of [t.prompt,t.decode]){
        assert.equal(p.projections,tensors*p.graphs);
        assert.equal(p.plans,2*layers*p.graphs);
        assert.equal(p.plansReused,layers*p.graphs);
        assert.equal(p.operandsReused,p===t.prompt?(layers-1)*promptTokens+1:layers*p.graphs);
        assert.equal(p.operands,(1+experts)*p.operandsReused);
        assert.equal(p.references,p.hits+p.prepared+p.direct+p.indexed);
      }
    }
  }
});
