import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectionStream} from '../src/host/projections.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import current from '../prism/verification.json' with {type:'json'};
import paired from '../prism/paired-verification.json' with {type:'json'};
import comparison from '../prism/package-comparison.json' with {type:'json'};
import control from '../prism/leaf-browser-control.json' with {type:'json'};

test('packaged projection choices preserve the reference distributions across input widths',()=>{
  assert.equal(current.modelKappa,graph.modelKappa);
  assert.equal(paired.modelKappa,graph.facets.desiredState.execution.schedule.routed.paired.modelKappa);
  assert.notEqual(current.executableSha256,paired.executableSha256);
  assert.deepEqual(current.coding.native,paired.coding.native);
  assert.deepEqual(current.control.scores,paired.control.scores);
  assert.deepEqual(current.scenarios.cold.scores,paired.scenarios.cold.scores);
  assert.equal(control.modelKappa,graph.facets.desiredState.execution.schedule.routed.control);
  assert.notEqual(current.executableSha256,control.executableSha256);
  assert.equal(current.weights,control.weights);
  assert.deepEqual(current.coding.prompt,control.coding.prompt);
  assert.deepEqual(current.coding.native,control.coding.native);
  assert.deepEqual(current.control.scores,control.control.scores);
  assert.deepEqual(current.native,control.native);
  assert.ok(current.projections.some(p=>p.counts.promptProjections && p.counts.plansReused));
  assert.ok(current.projections.some(p=>p.counts.projections>p.counts.promptProjections));
  let resident=0;
  for (const {counts:c,memory:m} of current.projections) {
    assert.equal(c.prefetches+c.hits,c.references);
    assert.equal(c.direct+c.indexed+c.prepared+c.hits,c.references);
    assert.equal(c.plans+c.plansReused,c.projections);
    assert.ok(m.liveBytes<=m.peakPayloadBytes && m.peakPayloadBytes<=m.grantBytes);
    resident+=c.prepared-c.retired;
    assert.ok(resident>=0);
    assert.equal(resident===0,m.liveBytes===0);
  }
});

test('only deltas enter projection counters, with independent per-graph byte gauges',async t=>{
  const read=projectionStream();
  const sdk=createTelemetry();
  t.after(()=>sdk.shutdown());
  const first=current.projections.find(p=>p.counts.references);
  const row=Object.assign({},...Object.values(first));
  const sample=read(row);
  assert.deepEqual(sample,first);
  sdk.providerLeaves(sample,current.providers.native);
  for(const change of [{extra:0},{plans:-1},{hits:row.hits+1},{plans:row.plans+1},
    {references:0},{grantBytes:row.peakPayloadBytes-1},{workerCpuNs:NaN}])
    assert.throws(()=>read({...row,...change}),/projection/);
  const second=read({...row,grantBytes:row.peakPayloadBytes});
  assert.ok([...Object.values(second.counts),...Object.values(second.spans),...Object.values(second.volume)].every(x=>x===0));
  sdk.providerLeaves(second,current.providers.native);
  const {metrics}=await sdk.snapshot();
  function metric(name,key,kind) {
    const data=metrics.find(m=>m.descriptor.name==='vtensor.'+name).dataPoints;
    return data.find(p=>p.attributes[key]===kind).value;
  }
  assert.equal(metric('projection.count','prism.projection','references'),row.references);
  assert.equal(metric('projection.duration','prism.projection','workerCpuNs'),row.workerCpuNs/1e9);
  assert.equal(metric('projection.volume','prism.projection','encodedBytes'),row.encodedBytes);
  assert.equal(metric('provider.memory','vtensor.memory.kind','projection.grantBytes'),row.peakPayloadBytes);
});

test('uncached package trials agree on every visible token and its top alternatives',()=>{
  assert.equal(comparison.weights,current.weights);
  assert.equal(comparison.request.cache_prompt,false);
  assert.equal(comparison.request.logprobs,true);
  assert.deepEqual(comparison.trials.map(x=>x.arm),['control','candidate','candidate','control']);
  const [reference]=comparison.trials;
  assert.ok(reference.text.trim() && reference.scoredTokens>0);
  assert.match(reference.scoreKappa,/^blake3:[0-9a-f]{64}$/);
  for(const row of comparison.trials){
    const pkg=row.arm==='control'?control:paired;
    assert.equal(row.modelKappa,pkg.modelKappa);
    assert.equal(row.executableSha256,pkg.executableSha256);
    for(const key of ['text','scoreKappa','scoredTokens']) assert.equal(row[key],reference[key]);
    for(const key of ['promptTokens','outputTokens']) assert.equal(row.metrics[key],reference.metrics[key]);
    const m=row.metrics;
    assert.ok(m.firstMs>0 && m.totalMs>=m.firstMs && m.decodeTokensPerSecond>0);
    assert.ok(m.diskBytesPerDecode>=0 && m.cpuSecondsPerDecode>0);
  }
});

test('join observations separate Linux file residency, anonymous storage and charged reads',async()=>{
  const {default:trace}=await import('../prism/projection-io.json',{with:{type:'json'}});
  assert.equal(trace.modelKappa,paired.modelKappa);
  assert.equal(trace.weights,current.weights);
  assert.deepEqual(trace.request,comparison.request);
  assert.deepEqual(trace.trials.map(t=>t.arm),['control','candidate','pressure']);
  const reference=comparison.trials[0];
  for(const {arm,scoreKappa,start,graphs} of trace.trials){
    assert.equal(scoreKappa,reference.scoreKappa);
    assert.equal(graphs.length,reference.metrics.outputTokens);
    let previous=start;
    for(const g of graphs) {
      assert.ok(g.read>=previous.read && g.major>=previous.major);
      assert.ok(g.anon>0 && g.file>0 && g.swap>=0 && g.routed>0);
      if(arm==='control') assert.equal(g.ranks,undefined);
      else {
        assert.ok(g.ranks.grant>=0 && g.ranks.hits>=0);
        if(arm==='candidate') assert.ok(g.ranks.live<=g.ranks.grant);
        else assert.equal(g.ranks.live,null);
      }
      previous=g;
    }
    if(arm!=='control') {
      assert.equal(graphs[0].ranks.hits,0);
      assert.ok(graphs.some(g=>g.ranks.hits>0));
    }
  }
});
