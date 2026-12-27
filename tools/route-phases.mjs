// Distinguish the first graph from time to first visible text. The event
// queue may let the worker start subsequent positions before the UI wakes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {transportBound} from './transport-bound.mjs';
import {decodeWindow} from './measure-fresh.mjs';
import reference from '../prism/verification.json' with {type:'json'};
import trace from '../prism/route-sample.json' with {type:'json'};
import comparison from '../prism/browser-fold.json' with {type:'json'};

export function phases({metrics,costs},groups=trace.groups) {
  const {tensors,width,expertBytesPerDecode}=comparison.routed;
  const {poolCapacityBytes:capacity}=costs;
  const after=decodeWindow({metrics,costs},reference.cold).positions;
  const steps=metrics.outputTokens-1;
  const prefix=groups.length-steps*tensors;
  assert.ok(prefix>0 && after<=steps);
  for(const group of groups.slice(prefix))assert.equal(group.length,width);
  // Every sampled decode position has a single complete visit per tensor.
  const initial=transportBound(groups.slice(0,prefix),capacity);
  const visible=transportBound(groups.slice(0,groups.length-after*tensors),capacity);
  const all=transportBound(groups,capacity);
  assert.equal(initial.repeatBytes,0,'cannot attribute initial reads without a separate sample');
  assert.equal(all.firstBytes,costs.firstReadBytes);
  assert.equal(all.repeatBytes,costs.withinVisitBytes);
  assert.equal(all.firstBytes+all.repeatBytes,initial.firstBytes+steps*expertBytesPerDecode);
  assert.equal(visible.firstBytes+visible.repeatBytes,initial.firstBytes+(steps-after)*expertBytesPerDecode);
  function interval(positions,firstBytes,repeated,reads) {
    const restored=reads-firstBytes,borrowed=repeated-restored;
    assert.ok(restored>=0 && borrowed>=0);
    return {positions,firstBytes,restored,borrowed,reads};
  }
  return {
    initial:interval(metrics.promptTokens,initial.firstBytes,0,initial.firstBytes),
    decodeThroughVisible:interval(steps-after,visible.firstBytes-initial.firstBytes,
      visible.repeatBytes,metrics.localBytesToVisible-initial.firstBytes),
    afterVisible:interval(after,all.firstBytes-visible.firstBytes,
      all.repeatBytes-visible.repeatBytes,costs.localBytes-metrics.localBytesToVisible),
  };
}

if (import.meta.main) {
  const [dir,source,early,serial]=process.argv.slice(2);
  const bytes=readFileSync(dir+'/routes.json');
  assert.deepEqual(JSON.parse(bytes),trace);
  const read=p=>JSON.parse(readFileSync(p));
  const workers={};
  for(const [schedule,path] of Object.entries({early,serial})){
    const run=read(path);
    assert.equal(run.weights,trace.weights);
    assert.deepEqual(run.routed,comparison.routed);
    assert.equal(run.text,comparison.text);
    const root=schedule==='early'?source:dir+'/recurrent';
    assert.deepEqual(readFileSync(root+'/esm/wasm/wllama.wasm'),readFileSync(dir+'/recurrent/esm/wasm/wllama.wasm'));
    workers[schedule]={application:kappa(readFileSync(root+'/esm/index.js')),
      ...run,phases:phases(run)};
  }
  console.log(JSON.stringify({weights:trace.weights,trace:kappa(bytes),
    worker:kappa(readFileSync(dir+'/recurrent/esm/wasm/wllama.wasm')),workers},null,2));
}
