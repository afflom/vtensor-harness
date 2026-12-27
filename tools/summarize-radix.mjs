// Reduce joined worker observations. Durations include worker waits, so
// synchronization and restoration must never be added to category totals.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import baseline from '../prism/packed-comparison.json' with {type:'json'};

const [radix,service,check,hosts]=process.argv.slice(2);
const {weights,modelKappa,request,promptTokens,outputTokens,scoreKappa}=baseline;
const control=baseline.trials.find(t=>t.series==='residency' && t.arm==='packed');
function compare(series,path) {
  const log=JSON.parse(readFileSync(path));
  for (const key of ['request','weights','modelKappa']) assert.deepEqual(log[key],baseline[key]);
  assert.deepEqual(log.trials.map(t=>t.arm),['reference','radix','radix','reference']);
  assert.equal(log.trials[1].backend,log.trials[2].backend);

  return log.trials.map(({arm,backend,firstMs,totalMs,start,graphs,scoreKappa:actual})=>{
    assert.equal(arm==='reference',backend===control.backend);
    assert.equal(graphs.length,outputTokens);
    assert.equal(actual,scoreKappa);
    const [first,...rest]=graphs;
    let live=0;
    function phase(initial,group) {
      const sum=f=>group.reduce((total,g)=>total+f(g),0);
      const last=group.at(-1);
      for (const g of group) {
        const {counts:c,memory:m,spans:s}=g.ranks;
        assert.equal(c.plans+c.plansReused,c.projections);
        assert.equal(c.hits+c.indexed+c.direct+c.prepared,c.references);
        assert.ok(c.operandsReused<=c.operands);
        assert.ok(g.restoration>=0 && g.restoration<=s.workerSpanNs);
        assert.ok(m.liveBytes<=m.peakPayloadBytes && m.peakPayloadBytes<=m.grantBytes);
        live+=c.prepared-c.retired;
        assert.ok(live>=0);
        assert.equal(live===0,m.liveBytes===0);
        if(g===first) assert.equal(c.prepared+c.hits,0);
        else assert.equal(c.promptProjections,0);
      }
      return {
        graphs:group.length,
        workNs:Object.fromEntries(Object.keys(first.work).map(k=>[k,sum(g=>g.work[k])])),
        readBytes:last.read-initial.read,majorFaults:last.major-initial.major,
        sampledMaxAnonBytes:Math.max(...group.map(g=>g.anon)),
        sampledMaxFileBytes:Math.max(...group.map(g=>g.file)),
        peakPayloadBytes:Math.max(...group.map(g=>g.ranks.memory.peakPayloadBytes)),
        minSpareBytes:Math.min(...group.map(g=>g.ranks.memory.grantBytes-g.ranks.memory.peakPayloadBytes)),
        restorationNs:sum(g=>g.restoration),borrowedBytes:sum(g=>g.ranks.volume.borrowedSourceBytes),
        counts:Object.fromEntries(['projections','promptProjections','references','plans','plansReused',
          'operands','operandsReused','hits','indexed','direct','prepared','retired']
          .map(k=>[k,sum(g=>g.ranks.counts[k])])),
      };
    }
    const prompt=phase(start,[first]),decode=phase(first,rest);
    assert.equal(prompt.counts.references,control.promptReferences);
    assert.equal(prompt.counts.plansReused,control.promptPlansReused);
    assert.equal(prompt.counts.operandsReused,control.promptOperandsReused);
    assert.equal(decode.counts.references,control.decodeReferences);
    // Keep the temporal association between page traffic and disappearing
    // representations. Phase sums alone cannot diagnose this interaction.
    let previous=first;
    const steps=rest.map(g=>{
      const {hits,prepared,retired}=g.ranks.counts;
      const sample=[g.read-previous.read,g.work.routed,g.restoration,
        hits,prepared,retired,g.ranks.memory.liveBytes,g.ranks.memory.grantBytes];
      previous=g;
      return sample;
    });
    return {series,arm,backend,firstMs,totalMs,stepsPerSecond:rest.length*1000/(totalMs-firstMs),prompt,decode,steps};
  });
}

const trials=[...compare('arithmetic',radix),...compare('service',service)];
assert.equal(new Set(trials.map(t=>t.backend)).size,3);
const columns=['readBytes','routedNs','restorationNs','hits','prepared','retired','liveBytes','grantBytes'];
const sources=Object.fromEntries(['prism/packed-comparison.json','prism/products/ops.rs','native/projection.patch',
  'prism/products/radix.rs','native/pointwise.rs','tools/radix.patch','tools/stage-radix.sh','tools/build-radix.sh',
  'tools/measure-radix.sh','tools/check-radix.rs','tools/check-radix.sh','tools/check-radix-hosts.sh',
  'tools/service.patch','prism/products/service.rs','tools/stage-service.sh','tools/radix-hosts.patch','tools/summarize-radix.mjs'].map(path=>[path,kappa(readFileSync(path))]));
const checked=JSON.parse(readFileSync(check));
const words=readFileSync(hosts);
assert.equal(words.length,(2+words.readUInt32LE(0)+words.readUInt32LE(4))*4);
checked.fixtureWords=words.readUInt32LE(4);
checked.fixtureKappa=kappa(words);
console.log(JSON.stringify({weights,modelKappa,request,promptTokens,outputTokens,scoreKappa,sources,checked,columns,trials},null,2)
  .replace(/\[\n(?: +\d+,?\n)+ +\]/g,group=>JSON.stringify(JSON.parse(group))));
