import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import baseline from '../prism/resolved-comparison.json' with {type:'json'};
const [kernel,arithmetic,residency]=process.argv.slice(2);
const {weights,modelKappa,request,promptTokens,outputTokens,scoreKappa}=baseline;
const raw=baseline.trials.find(t=>t.experiment==='corrected' && t.arm==='resolved');
const trials=[];
for (const [series,path] of Object.entries({arithmetic,residency})) {
  const log=JSON.parse(readFileSync(path));
  assert.deepEqual(log.request,request);
  assert.equal(log.weights,weights);
  assert.equal(log.modelKappa,modelKappa);
  assert.deepEqual(log.trials.map(t=>t.arm),['reference','packed','packed','reference']);
  for(const t of log.trials){
    const {arm,graphs,backend,firstMs,totalMs,start}=t;
    const measured=series==='residency' && arm==='packed';
    assert.equal(t.scoreKappa,scoreKappa);
    assert.equal(arm==='reference',backend===raw.backend);
    assert.equal(graphs.length,outputTokens);
    const [first,...remaining]=graphs;
    const last=graphs.at(-1);
    let published=0;
    for(const [i,g] of graphs.entries()){
      const {counts:c,memory:m}=g.ranks;
      assert.equal(c.plans+c.plansReused,c.projections);
      assert.equal(c.projections,i===0?raw.prompt.projections:raw.decode.projections/raw.decode.graphs);
      assert.equal(c.operands,i===0?raw.prompt.operands:raw.decode.operands/raw.decode.graphs);
      assert.equal(c.hits+c.indexed+c.direct+c.prepared,c.references);
      assert.equal(c.references,i===0?raw.prompt.references:raw.decode.references/raw.decode.graphs);
      assert.equal(c.plansReused,raw.prompt.plansReused);
      assert.equal(c.operandsReused,i===0?raw.prompt.operandsReused:raw.decode.operandsReused/raw.decode.graphs);
      assert.ok(m.liveBytes<=m.peakPayloadBytes && m.peakPayloadBytes<=m.grantBytes);
      published+=c.prepared-c.retired;
      assert.ok(published>=0);
      assert.equal(published===0,m.liveBytes===0);
      if(i===0)assert.equal(c.prepared+c.hits,0);
      else assert.equal(c.promptProjections,0);
      if(measured) assert.ok(Number.isSafeInteger(g.restoration)&&g.restoration>=0&&g.restoration<=g.ranks.spans.workerSpanNs);
      else assert.equal(g.restoration,undefined);
    }
    const sum=f=>remaining.reduce((n,g)=>n+f(g),0);
    trials.push({series,arm,backend,firstMs,totalMs,stepsPerSecond:remaining.length*1000/(totalMs-firstMs),
      promptReadBytes:first.read-start.read,decodeReadBytes:last.read-first.read,
      promptRoutedNs:first.work.routed,decodeRoutedNs:sum(g=>g.work.routed),
      promptCpuNs:first.ranks.spans.workerCpuNs,decodeCpuNs:sum(g=>g.ranks.spans.workerCpuNs),
      promptCalibrationNs:first.ranks.spans.quoteNs,decodeCalibrationNs:sum(g=>g.ranks.spans.quoteNs),
      decodeWorkerSpanNs:sum(g=>g.ranks.spans.workerSpanNs),
      decodeFaultWaitNs:measured?sum(g=>g.restoration):undefined,
      decodeMajorFaults:last.major-first.major,
      decodeReferences:sum(g=>g.ranks.counts.references),
      activeGrants:published,
      promptReferences:first.ranks.counts.references,
      promptPlansReused:first.ranks.counts.plansReused,
      promptOperandsReused:first.ranks.counts.operandsReused,
      hits:sum(g=>g.ranks.counts.hits),prepared:sum(g=>g.ranks.counts.prepared),
      retired:sum(g=>g.ranks.counts.retired),borrowedBytes:sum(g=>g.ranks.volume.borrowedSourceBytes),
      peakPayloadBytes:Math.max(...graphs.map(g=>g.ranks.memory.peakPayloadBytes)),
      minSpareBytes:Math.min(...graphs.map(g=>g.ranks.memory.grantBytes-g.ranks.memory.peakPayloadBytes)),
      finalLiveBytes:last.ranks.memory.liveBytes,
    });
  }
}
const timings=[],checked={};
for(const line of readFileSync(kernel,'utf8').trim().split('\n')){
  const [grid,rows,blocks,width]=line.split(' ');
  if(rows==='checked')checked[grid]=Number(blocks);
  else {
    const [expandedNs,packedNs,borrowNs]=JSON.parse(line.slice(line.indexOf('[')));
    timings.push({grid,rows:Number(rows),blocks:Number(blocks),width:Number(width),expandedNs,packedNs,borrowNs});
  }
}
const sources=Object.fromEntries(['prism/resolved-comparison.json','prism/products/packed.rs','prism/products/exposure.rs',
  'prism/products/packed-fold.rs','tools/check-disclosed.rs','tools/check-operations.rs','tools/check-portable.mjs',
  'tools/check-admission.rs','native/packed.rs','native/recall.rs','tools/check-packed.rs','tools/packed.patch','tools/exposure.patch',
  'tools/build-packed.sh','tools/stage-packed.sh','tools/stage-exposure.sh','tools/measure-packed.mjs','tools/summarize-packed.mjs'
].map(path=>[path,kappa(readFileSync(path))]));
console.log(JSON.stringify({weights,modelKappa,request,promptTokens,outputTokens,scoreKappa,sources,checked,timings,trials},null,2));
