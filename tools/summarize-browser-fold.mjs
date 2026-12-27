// Numerical and transport evidence from fresh processes only. The same JS
// and checkpoint must surround every worker in the comparison.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {decodeWindow} from './measure-fresh.mjs';
import current from '../prism/verification.json' with {type:'json'};
import previous from '../prism/representation-comparison.json' with {type:'json'};

const [baseline, compact, recurrent, input, ...samples] = process.argv.slice(2);
const read = path => JSON.parse(readFileSync(path));
const request = read(input);
assert.deepEqual(request, previous.request);
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const workers = {baseline,compact,recurrent};
const glue = ['esm/index.js','check-gguf.mjs', ...['startup.mjs','weight-reader.mjs','shards.mjs','harness.wasm']
  .map(name=>'examples/main/overlay/src/lib/wllama/'+name)];
const shared=Object.fromEntries(glue.map(file=>[file,hash(join(baseline,file))]));
for(const build of Object.values(workers)) for(const file of glue)
  assert.equal(hash(join(build,file)),shared[file]);
const artifacts=Object.fromEntries(Object.entries(workers).map(([name,build])=>
  [name,hash(join(build,'esm/wasm/wllama.wasm'))]));
assert.equal(artifacts.baseline,current.wasmSha256);
assert.equal(new Set(Object.values(artifacts)).size,Object.keys(workers).length);

const trials=[];
for (let i=0;i<samples.length;i+=2) {
  const worker=samples[i];
  assert.ok(Object.hasOwn(workers,worker));
  const run=read(samples[i+1]);
  const {costs:c,metrics:m}=run;
  assert.equal(run.host,'browser');
  assert.equal(run.weights,current.weights);
  assert.equal(run.text,previous.text);
  assert.deepEqual(run.routed,previous.routed);
  assert.equal(m.promptTokens,previous.candidate.mean.promptTokens);
  assert.equal(m.outputTokens,previous.candidate.mean.outputTokens);
  assert.equal(c.firstReadBytes,c.firstVerifyBytes);
  assert.equal(c.localBytes,c.firstReadBytes+c.withinReadBytes);
  assert.equal(c.withinVisitBytes,c.withinReadBytes+c.withinResidentBytes);
  assert.ok(c.withinResidentBytes>0 && c.poolPeakBytes<=c.poolCapacityBytes);
  assert.equal(c.crossVisitCount,0);
  assert.equal(c.withinVerifyBytes,0);
  assert.equal(c.poolPressure,0);
  assert.equal(c.unconfirmed,0);
  trials.push({worker,metrics:m,costs:c,postVisible:decodeWindow(run,current.cold)});
}
for(const worker of Object.keys(workers))assert.ok(trials.some(t=>t.worker===worker));
console.log(JSON.stringify({modelKappa:current.modelKappa,weights:current.weights,
  request,text:previous.text,routed:previous.routed,shared,artifacts,trials},null,2));
