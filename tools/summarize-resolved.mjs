// Graph boundaries distinguish evaluation of the prompt from subsequent
// single positions. Counting expert slots as token positions is incorrect.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import baseline from '../prism/projection-io.json' with {type:'json'};
import comparison from '../prism/package-comparison.json' with {type:'json'};

const {modelKappa,weights,request}=baseline;
const {scoreKappa,metrics}=comparison.trials[0];
const {promptTokens,outputTokens}=metrics;
const [serial,demand,corrected,activation]=process.argv.slice(2);
const trials=[];
function segment(start,graphs){
  const end=graphs.at(-1);
  const sum=f=>graphs.reduce((n,g)=>n+f(g),0);
  const segment={
    graphs:graphs.length,
    readBytes:end.read-start.read,
    majorFaults:end.major-start.major,
    routedNs:sum(g=>g.work.routed),
    activationNs:sum(g=>g.work.activation),
    tailNs:sum(g=>g.work.tail),
  };
  if(end.ranks){
    for(const key of ['projections','plans','plansReused','operands','operandsReused',
      'references','hits','prepared','retired','direct','indexed','quotes','observations'])
      segment[key]=sum(g=>g.ranks.counts[key]);
    // quotes counts new geometry keys. A later measurement may complete
    // a partial quote in place without introducing a new geometry.
    segment.newGeometries=segment.quotes;
    delete segment.quotes;
    for(const key of ['quoteNs','probeCpuNs','workerCpuNs','workerSpanNs'])
      segment[key]=sum(g=>g.ranks.spans[key]);
    for(const key of ['encodedBytes','quoteBytes','borrowedSourceBytes'])
      segment[key]=sum(g=>g.ranks.volume[key]);
  }
  return segment;
}
for(const [experiment,path] of Object.entries({serial,demand,corrected})){
  const record=JSON.parse(readFileSync(path));
  assert.equal(record.modelKappa,modelKappa);
  assert.equal(record.weights,weights);
  assert.deepEqual(record.request,request);
  const order=record.trials.map(t=>t.arm);
  assert.deepEqual(order,order.toReversed());
  assert.ok(order.includes('candidate') && order.includes('resolved'));
  for(const t of record.trials){
    const {arm,backend,firstMs,totalMs,start,graphs}=t;
    assert.equal(t.scoreKappa,scoreKappa);
    assert.equal(graphs.length,outputTokens);
    assert.ok(totalMs>firstMs && firstMs>0);
    if(arm!=='resolved') assert.equal(backend,baseline.trials.find(t=>t.arm===arm).backend);
    const [first,...rest]=graphs;
    for(const {ranks} of graphs){
      assert.equal(!!ranks,arm!=='control');
      if(!ranks) continue;
      const {counts:c,memory:m}=ranks;
      assert.equal(c.references,c.hits+c.prepared+c.direct+c.indexed);
      assert.equal(c.projections,c.plans+c.plansReused);
      assert.ok(m.liveBytes<=m.peakPayloadBytes && m.peakPayloadBytes<=m.grantBytes);
    }
    if(experiment==='corrected' && arm==='resolved'){
      for(const g of rest){
        assert.equal(g.ranks.counts.promptProjections,0);
        assert.equal(g.ranks.counts.promptPublications,0);
        assert.equal(g.ranks.spans.promptNs,0);
      }
      const c=first.ranks.counts;
      // The last layer serves only the position requesting logits.
      assert.equal(c.promptProjections,c.projections-c.projections/c.plansReused);
    }
    trials.push({experiment,arm,backend,firstMs,totalMs,
      decodePerSecond:(graphs.length-1)*1000/(totalMs-firstMs),
      prompt:segment(start,[first]),decode:segment(first,rest),
      peakPayloadBytes:first.ranks && Math.max(...graphs.map(g=>g.ranks.memory.peakPayloadBytes)),
      minimumGrantBytes:first.ranks && Math.min(...graphs.map(g=>g.ranks.memory.grantBytes)),
      minSpareBytes:first.ranks && Math.min(...graphs.map(({ranks:{memory:m}})=>m.grantBytes-m.peakPayloadBytes)),
      finalLiveBytes:graphs.at(-1).ranks?.memory.liveBytes,
      maxSampledRssBytes:Math.max(...graphs.map(g=>g.anon+g.file)),
    });
  }
}
const [count,...samples]=readFileSync(activation,'utf8').trim().split('\n');
const words=Number(count.match(/^(\d+) activation words matched$/)[1]);
const timings=samples.map(s=>{
  const [,resolved,n,ns]=s.match(/^resolved=(true|false) (\d+) vectors in (\d+) ns$/);
  return {resolved:resolved==='true',vectors:Number(n),ns:Number(ns)};
});
const sources=Object.fromEntries([
  'native/resolve-vector.mjs','native/check-vector.rs','prism/products/eligibility.rs',
  'tools/build-resolved.sh','tools/down.patch','tools/positions.patch','tools/priced-probes.patch',
  'tools/measure-resolved.mjs','tools/summarize-resolved.mjs'
].map(path=>[path,kappa(readFileSync(path))]));
console.log(JSON.stringify({modelKappa,weights,request,scoreKappa,promptTokens,outputTokens,
  sources,activation:{words,timings},trials},null,2));
