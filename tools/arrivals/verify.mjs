// Bind the public qualification observations to the diagnostic executable.
// Keep raw worker events local. Reproduction creates a new timing receipt.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {dictionary} from '../../native/continuous/model.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {verify as prior} from '../chain/verify.mjs';
import {report} from './report.mjs';
import baseline from '../../prism/rows/emission.json' with {type:'json'};
import reference from '../../prism/rows/result.json' with {type:'json'};
import chain from '../../prism/chain/trials.json' with {type:'json'};

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));
export function admission(emission,flow){
  const {validation,wasm,runs}=emission;
  const {modelKappa,...model}=validation.prismModel;
  assert.equal(modelKappa,identity(model));
  assert(validation.complete&&validation.semanticValid&&!validation.contradictions.length);
  assert.equal(validation.modelKappa,modelKappa);
  assert.equal(wasm.modelKappa,modelKappa);
  assert(wasm.compiled&&wasm.conforms);
  assert.equal(kappa(Buffer.from(wasm.bodyBase64,'base64')),wasm.blake3);
  for(const run of runs)assert(run.modelKappa===modelKappa&&run.wasmBlake3===wasm.blake3&&run.status==='executed');
  assert.deepEqual(runs.map(r=>r.executionResult),baseline.runs.map(r=>r.executionResult));
  const {execution,flowControl}=model.facets.desiredState;
  const {arrivals,continuous,previousProvider}=execution.schedule;
  const base=baseline.validation.prismModel.facets.desiredState;
  assert.equal(previousProvider,base.runtime.native.providerSha256);
  assert.deepEqual(continuous,base.execution.schedule.continuous);
  const {output,...proof}=arrivals;
  assert.equal(proof.input,continuous.output);
  assert.equal(proof.before,continuous.updates.leaves.after);
  assert.notEqual(proof.before,proof.after);
  assert.equal(output,identity(proof));
  const steps=execution.sequence.steps.map((id,i,ids)=>({id,payloadKappa:i?wasm.blake3:modelKappa,
    requires:i?[ids[i-1]]:[]}));
  const seal=check({steps,action:'create',initialCredits:flowControl.initialCredits},flow);
  return {modelKappa,seal,arrivals};
}
export function compare(trial,modelKappa){
  assert.equal(trial.modelKappa,modelKappa);
  assert.equal(trial.weights,dictionary.root);
  assert.deepEqual([...trial.order].sort(),['isolated','overlap']);
  assert(['released','adjacent'].includes(trial.fixture));
  const outputs=rows=>rows.map(r=>[r.input,r.output,r.scores]);
  const {isolated,overlap}=trial;
  assert.deepEqual(outputs(isolated.readers),outputs(overlap.readers));
  if(trial.fixture==='released')assert.deepEqual(overlap.readers.map(r=>[r.input,r.output]),reference.reference);
  else assert.deepEqual(overlap.readers.map(r=>r.scores),chain.coding[0].rows.filter(r=>r.name!=='descendant').map(r=>r.scores));
  for(const phase of [isolated,overlap]){
    const {summary,readers}=phase;
    const intersection=Math.min(...readers.map(r=>r.lastJoinLowerNs))-
      Math.max(...readers.map(r=>r.firstReadyUpperNs));
    if(phase===overlap)assert(intersection>0);
    else assert(intersection<=0);
    assert(summary.requests>0&&summary.coordinates>0&&summary.coordinates<=summary.requests);
    assert.equal(summary.requests,readers.reduce((n,r)=>n+r.references,0));
    for(const r of readers){
      assert.equal(r.references,r.direct+r.indexed+r.prepared+r.hits);
      assert(r.elapsedMs>0&&r.positions>0&&r.graphs>0);
    }
    for(const stage of ['beforeIssue','beforeFirst','afterIssue','concurrentSpans']){
      const {certain,possible}=summary[stage];
      assert([certain,possible].every(Number.isSafeInteger));
      assert(0<=certain&&certain<=possible&&possible<=summary.visits);
      if(phase===isolated)assert.equal(possible,0);
    }
  }
}
export async function plan(dir){
  const emission=read(dir,'emission'),flow=read(dir,'flow');
  const provider=admission(emission,flow),steps=[];
  function add(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const base=add('verified-hosts',await prior('prism/chain'));
  const lowering=add('probe',[provider,dictionary.key,identity(emission),identity(flow),
    ...['native/arrivals/lower.sh','native/arrivals/lower.mjs','tools/arrivals/build.sh',
      'tools/arrivals/prepare.mjs','tools/arrivals/bind.mjs'].map(source)],base);
  const evidence=add('clock-and-lanes',['src/prism/coincidence.mjs','tools/arrivals/report.mjs',
    'tools/arrivals/observe.sh','tools/arrivals/measure.mjs','tools/demand/stage.mjs'].map(source),lowering);
  const trials=read(dir,'trials');
  assert.deepEqual(new Set(trials.map(t=>t.fixture)),new Set(['released','adjacent']));
  const checks=trials.map((trial,i)=>{
    compare(trial,provider.modelKappa);
    const trace=add('fixture-'+i,[trial.fixture,trial.trace,trial.order],evidence);
    return add('comparison-'+i,trial,...trial.order.map(k=>add(k+'-'+i,trial[k],trace)));
  });
  add('bounds',source('tools/arrivals/verify.mjs'),...checks);
  return {steps,action:'create',initialCredits:reference.build.credits};
}
export async function verify(dir){
  return check(await plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,tree,...paths]=process.argv.slice(2);
  if(tree){
    const trials=paths.map(path=>{
      const b=readFileSync(path);
      return {...report(JSON.parse(b)),trace:kappa(b)};
    });
    for(const name of ['flow','emission'])writeRecord(join(dir,name+'.json'),read(join(tree,'prism'),name));
    writeRecord(join(dir,'trials.json'),trials);
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir)));
  }
  console.log(await verify(dir));
}
