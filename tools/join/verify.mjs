// Replay admission, host lowering, emitted loop relationships and delivery
// independently. Only operation names, edges and addresses leave this host.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {bindGuest} from '../../src/prism/admission.mjs';
import {lower} from '../../native/join/lower.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verifyOutcomes} from '../equations/browser.mjs';
import numerical from '../../prism/lanes/numerical.json' with {type:'json'};
import release from '../../prism/lanes/result.json' with {type:'json'};
import admitted from '../../prism/lanes/emission.json' with {type:'json'};
import parent from '../../prism/lanes/browser.json' with {type:'json'};
import state from '../../prism/lanes/probe.json' with {type:'json'};
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const files=(...paths)=>paths.map(f=>identity(readFileSync(f,'utf8')));
const positive=x=>Number.isFinite(x)&&x>0;
const count=x=>Number.isSafeInteger(x)&&x>=0;
export function verifyCode(code,groups,provider){
  const [published,rebuilt,lowered]=code.linux;
  assert.equal(published.artifact,admitted.validation.prismModel.facets.desiredState.runtime.native.providerSha256);
  assert.equal(lowered.artifact,provider);
  for(const variant of [rebuilt,lowered])assert.deepEqual(variant.bodies,published.bodies);
  const [before,after]=code.browser;
  assert.equal(before.artifact,parent.wasmSha256);
  assert.notEqual(after.body,before.body);
  assert.deepEqual(before.producer,before.consumer);
  assert(after.producer.length&&after.consumer.length===after.producer.length+1);
  assert.deepEqual(after.consumer.slice(0,-1),after.producer);
  for(const op of ['dots','swizzles'])assert.equal(after[op],before[op]*groups);
}
export function validate(record){
  const {linux,browser,build,application,code,checks,control,candidate,restart,proof,pairs,session}=record;
  assert.deepEqual(linux.contract,browser.contract);
  const {groups}=linux.contract;
  for(const [host,path] of [['linux','native/packed.rs'],['browser','tools/browser-ranks.rs']]){
    const {proof}=lower(host,readFileSync(path,'utf8'),groups,numerical[host]);
    assert.deepEqual(record[host],proof);
  }
  // Reconstruct the exact twelve-facet application from its predecessor.
  const model=structuredClone(admitted.validation.prismModel);
  const {runtime,execution,flowControl}=model.facets.desiredState;
  execution.schedule.previousProvider=runtime.native.providerSha256;
  execution.schedule.routed.backend=build.backend;
  execution.schedule.join=linux;
  runtime.native.providerSha256=build.provider;
  runtime.patchKappa=build.patch;
  model.modelKappa=build.modelKappa;
  const {validation,wasm,runs,flow}=application;
  bindGuest(model,{validation:{...validation,prismModel:model},wasm,runs});
  const steps=execution.sequence.steps.map((id,i,all)=>({id,requires:i?[all[i-1]]:[],
    payloadKappa:i?wasm.blake3:model.modelKappa}));
  assert.equal(check({action:'create',initialCredits:flowControl.initialCredits,steps},flow),build.checkpointKappa);
  verifyCode(code,groups,build.provider);
  for(const name of ['Indexed','Explicit','ranks'])assert(positive(checks[name]));
  for(const key of ['modelKappa','runtime'])assert.equal(restart[key],build[key]);
  assert.equal(restart.weights,release.build.weights);
  for(const key of ['live','reopened','cold']){
    const run=restart[key],ref=state[key];
    for(const field of ['cached','fresh','request','answer'])assert.equal(run[field],ref[field]);
    assert(positive(run.elapsedMs));
  }
  for(const trials of [control,candidate]){
    const phases=['isolated','overlap'];
    assert.deepEqual(trials.map(t=>t.order),[phases,[...phases].reverse()]);
    for(const {traffic,measurements} of trials){
      assert.equal(traffic.length,phases.length*release.teams.isolated.length);
      assert.deepEqual(measurements.paired.map(p=>[p.prompt,p.generated]),
        release.teams.isolated.map(r=>[r.timings.prompt_n,r.timings.predicted_n]));
      for(const r of measurements.paired)assert(r.elapsedMs.every(positive)&&r.readBytes.every(count));
      for(const t of traffic)assert(positive(t.references)&&count(t.hits)&&t.hits<=t.references&&count(t.sourceBytes));
    }
  }
  verifyOutcomes(proof);
  const modules=code.browser.map(v=>v.artifact);
  assert.equal(proof.wasmSha256,modules[1]);
  assert.deepEqual(pairs.map(p=>p.wasmSha256),[...modules,...modules.reverse()]);
  assert.equal(session.wasmSha256,proof.wasmSha256);
  assert.equal(session.workers,proof.activation.workers);
  assert.deepEqual(Object.keys(session.runs).sort(),Object.keys(parent.runs).sort());
  // Require execution evidence beyond the cold calibration. A hit
  // witnesses a borrowed representation, not a cross-request traversal.
  assert(session.runs.extend.usage.cached>0);
  assert(session.runs.prefill.usage.cached===0&&session.runs.prefill.costs.rankHits>0);
  assert(Object.values(session.runs).some(r=>r.costs.rankPublishes>0));
  for(const [name,row] of Object.entries(session.runs)){
    assert.deepEqual(row.usage,parent.runs[name].usage);
    assert.deepEqual(row.scores,parent.runs[name].scores);
    assert(positive(row.elapsedMs));
    const {rankOffers,rankPublishes,rankHits,rankReads,rankIncomplete}=row.costs;
    assert([rankOffers,rankPublishes,rankHits,rankReads].every(count));
    assert(rankPublishes<=rankOffers);
    assert.equal(rankIncomplete,0);
    assert.equal(rankHits>0,rankReads>0);
  }
  for(const {usage,scores,workers,elapsedMs,costs} of pairs){
    assert.deepEqual(usage,parent.runs.prefill.usage);
    assert.deepEqual(scores,parent.runs.prefill.scores);
    assert.equal(workers,parent.activation.workers);
    assert(positive(elapsedMs)&&positive(costs.sourceBytes));
    for(const key of ['rankOffers','rankPublishes','rankHits','rankReads'])assert(count(costs[key]),key);
    assert(costs.rankPublishes<=costs.rankOffers);
    assert.equal(costs.rankHits>0,costs.rankReads>0);
  }
}
export function plan(dir){
  const record=read(dir,'observations');
  validate(record);
  const steps=[];
  function add(id,body,...requires){
    steps.push({id,payloadKappa:identity(body),requires});
    return id;
  }
  const {linux,browser,build,application,code,checks,control,candidate,restart,proof,pairs,session}=record;
  const root=add('authorized-frontier',[linux.contract,release.build]);
  const domain=add('ordered-coefficients',files('native/join/lower.mjs','native/join/groups.rs',
    'native/join/lower.sh','tools/join/prepare.mjs','tools/join/bind.mjs','tools/join/build.sh',
    'tools/join/browser.sh','tools/join/inspect.mjs'),root);
  const results=[];
  for(const [host,graph] of Object.entries({linux,browser})){
    const view=add(host+'-producer',[graph,code[host]],domain);
    const columns=add(host+'-private-columns',graph.input,root);
    const fold=add(host+'-fold',[checks,graph.output],view,columns);
    results.push(add(host+'-delivered',host==='linux'?[build,application,control,candidate,restart]:[proof,pairs,session],fold));
  }
  add('matched-outcomes',files('tools/join/qualify.sh','tools/join/collect.mjs','tools/join/verify.mjs','tools/join/trial.mjs',
    'tools/join/pair.sh','tools/join/ranks.sh','tools/check-rank-rows.rs','tools/check-packed.rs',
    'test/join.test.mjs'),...results);
  return {action:'create',initialCredits:release.build.credits,steps};
}
export function verify(dir){return check(plan(dir),read(dir,'receipt'));}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  assert(action===undefined||action==='issue');
  if(action)writeRecord(join(dir,'receipt.json'),await issue(plan(dir)));
  console.log(verify(dir));
}
