import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {graph,read,sources} from '../headers/verify.mjs';
import {inspect} from '../package-source/verify.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import delivery from '../../prism/image-grant/delivery.json' with {type:'json'};
import numerical from '../../prism/linear-use/lifecycle.json' with {type:'json'};

const files=['image/check-bundle.mjs','image/offline.mjs','package-source/chat.mjs','cover/trial.mjs',
  'occupancy/probe.mjs','probe-browser.mjs','live-columns/run.sh','live-columns/probe.mjs',
  'live-columns/observe.mjs','live-columns/samples.mjs','live-columns/verify.mjs'].map(f=>'tools/'+f);

export function validate(row,spans,reference){
  const stream=reference.task==='stream';
  for(const key of ['arm','volume','task','usage','scores','text'])assert.deepEqual(row[key],reference[key],key);
  assert.equal(row.unconfirmed,0);
  const c=row.counters;
  assert.equal(c.operandPins,c.operandDrains);
  assert(c.poolPeakBytes<=c.poolCapacityBytes);
  for(const k of ['transportColumns','routeMacs','routeCoefficients'])assert.equal(c[k],reference.counters[k]);
  const edges=stream?['prism:ready','prism:first','prism:done']:['prism:ready','prism:done'];
  assert.equal(spans.length,edges.length-1);
  for(const [i,span] of spans.entries()){
    assert.equal(span.from,edges[i]);
    assert.equal(span.to,edges[i+1]);
    assert(Number.isFinite(span.rendererSeconds)&&span.rendererSeconds>0);
    assert(Number.isSafeInteger(span.elapsedUs)&&span.elapsedUs>0);
    assert(Number.isSafeInteger(span.numericalProfiles)&&span.numericalProfiles>0);
    assert(Object.values(span.samples).every(n=>Number.isSafeInteger(n)&&n>0));
    assert(Object.keys(span.samples).some(k=>k.startsWith('module/')));
  }
  return {row,spans};
}
export function evidence(dir){
  const verified=read(dir,'verified'),offline=read(dir,'offline');
  assert.deepEqual(verified,delivery);
  inspect(offline);
  assert.deepEqual(offline.certificate,verified.certificate);
  const workload=task=>validate(read(dir,task),read(dir,task+'-samples'),
    read('prism/volume-grant','image-forward-control-'+task));
  return graph([
    ['package',[],verified],
    ['offline',['package'],offline],
    ['worker',['package'],{worker:numerical.worker,wasm:numerical.wasmSha256,inputs:sources(files)}],
    ['prefill',['worker'],workload('prefill')],
    ['stream',['worker'],workload('stream')],
    ['observations',['offline','prefill','stream'],{dimensions:['time','rendererCPU','samples','readerBytes','routeMacs','occupancy']}]
  ]);
}
export async function verify(dir,action='check'){
  const flow=evidence(dir);
  if(action==='inspect')return flow;
  if(action==='issue'){
    const target=join(dir,'equivalence.json');
    assert(!existsSync(target));
    writeRecord(target,await issue(flow));
  }
  return check(flow,read(dir,'equivalence'));
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
