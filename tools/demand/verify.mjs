// Publish only evidence, never local trace lines, PIDs or memory addresses.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {decision,admit} from './decision.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as parent} from '../lanes/verify.mjs';
import {verifyRuns} from './outcomes.mjs';
import {lower} from './lower.mjs';
import {meter} from './reader.mjs';
import control from '../../prism/lanes/browser.json' with {type:'json'};
import service from '../../prism/lanes/result.json' with {type:'json'};
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
export function compare(samples,report,ranges){
  const expected=[control,report];
  assert.deepEqual(samples.map(t=>t.module),[...expected,...expected.toReversed()].map(r=>r.worker.moduleSha256));
  for(const sample of samples){
    assert.deepEqual(sample.usage,control.runs.prefill.usage);
    assert.equal(sample.workers,samples[0].workers);
    assert(sample.workers>0&&sample.elapsedMs>0);
    assert.equal(sample.sourceBytes,ranges.graphBytes);
    assert.equal(sample.leafReads,ranges.operands);
    assert.equal(sample.firstVerifyBytes,ranges.verifiedBytes);
    assert.equal(sample.firstInstallBytes,ranges.installedBytes);
    assert.equal(sample.transportPeakBytes,ranges.transportPeakBytes);
    assert(sample.localMicros>=sample.hashMicros&&sample.hashMicros>0);
  }
}
export function plan(dir){
  const steps=[];
  const add=(id,payload,...requires)=>{
    steps.push({id,payloadKappa:identity(payload),requires});
    return id;
  };
  const files=(...list)=>list.map(path=>kappa(readFileSync(path)));
  const root=add('released-provider',parent('prism/lanes'));
  const catalog=add('verified-operands',files('prism/experts.json','prism/qwen.json','src/host/projections.mjs'),root);
  const observation=add('source-observation',files('tools/demand/observe.sh','tools/demand/stage.mjs',
    'tools/stream/host.mjs','tools/demand/browser.mjs','tools/demand/mappings.mjs','tools/demand/report.mjs'),catalog);
  const source=read(dir,'source');
  const {initial}=source.diagnostic;
  assert.deepEqual(initial,read('prism/demand','source').diagnostic.initial);
  const order=source.trials.map(t=>t.order);
  assert.deepEqual(order,[['isolated','overlap'],['overlap','isolated']]);
  for(const t of [...source.trials,source.diagnostic]){
    for(const row of t.projection){
      assert.equal(row.references,row.hits+row.prefetches);
      assert(row.sourceBytes>=0&&row.borrowedBytes>=0);
    }
  }
  const traced=add('verified-requests',source,observation);
  const program=read(dir,'read');
  assert.deepEqual(program,read('prism/demand','read'));
  assert.equal(program.host,kappa(readFileSync('dist/harness.wasm')));
  assert.equal(program.program,kappa(Buffer.from(program.wasm,'base64')));
  const kernel=add('vram-closure',[program,...files('tools/demand/kernel.mjs','tools/demand/qualify.sh')],root);
  const reader=read(dir,'reader');
  assert.notEqual(reader.input,reader.output);
  const generated=add('generated-reads',[reader,identity(lower()),identity(meter()),
    ...files('tools/demand/lower.mjs','tools/demand/reader.mjs','src/prism/gather.mjs',
      'src/host/weight-reader.mjs','pages/bind-worker.mjs')],kernel,traced);
  const browser=read(dir,'browser');
  verifyRuns(browser);
  const results=add('browser-outcomes',[browser,...files('tools/demand/outcomes.mjs')],generated);
  const ranges=read(dir,'ranges');
  for(const [key,value] of Object.entries(initial))assert.equal(ranges[key],value);
  assert(ranges.reads>=ranges.gathers&&ranges.reads<=ranges.operands);
  assert.equal(ranges.verifiedBytes,initial.expertBytes);
  assert.equal(ranges.installedBytes,initial.expertBytes);
  assert.deepEqual(ranges.worker,browser.worker);
  const spans=add('exact-cover',ranges,results,traced);
  const samples=read(dir,'paired');
  compare(samples,browser,ranges);
  const verdict=decision(samples,control.worker,browser.worker);
  const timing=add('paired-execution',[samples,verdict,...files('tools/demand/pair.mjs',
    'tools/demand/decision.mjs','tools/demand/verify.mjs')],spans);
  const rejection=add('failure-effects',files('test/mapped-demand.test.mjs'),generated);
  add('qualified-measurements',browser.worker,timing,rejection);
  return {action:'create',initialCredits:service.build.credits,steps};
}
export function verify(dir){
  const witness=check(plan(dir),read(dir,'receipt'));
  admit({samples:read(dir,'paired'),control:control.worker,candidate:read(dir,'browser').worker},publishedWorker());
  return witness;
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  assert(action===undefined||action==='issue');
  if(action)writeRecord(join(dir,'receipt.json'),await issue(plan(dir)));
  console.log(verify(dir));
}
