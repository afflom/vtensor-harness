// A numerical continuation, its physical backing and its proof have
// independent lifetimes. Require evidence from each before publication.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {readObjects} from '../../node_modules/prism-code/src/uorc.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {runtimeAsset} from '../stream/host.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as previous,barriers} from '../overlap/verify.mjs';
import {validate} from '../cohort/verify.mjs';
import {verify as delivery} from '../continuity/verify.mjs';
import {validate as team} from '../readiness/verify.mjs';
const parent='prism/overlap';
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const source=name=>identity(readFileSync(name,'utf8'));
const positive=value=>Number.isSafeInteger(value)&&value>0;

export function witness({bytes,kappa,controlMicros,spans,initial,restored,closed}){
  assert.equal(bytes,read(parent,'upgrade').saved.bytes);
  assert.match(kappa,/^blake3:[0-9a-f]{64}$/);
  assert(positive(controlMicros));
  assert.deepEqual(spans.map(s=>s.kind),['publish','activation']);
  for(const span of spans){
    assert.equal(span.bytes,bytes);
    assert(positive(span.micros));
  }
  const counters={verifiedBytes:bytes,retainedBytes:bytes,borrowedBytes:0,
    checks:1,borrows:0,prepared:0,promotions:0,suspensions:0,discharged:0,queued:0,inflight:0};
  assert.deepEqual(initial,{...counters,borrows:2,borrowedBytes:bytes*2});
  assert.deepEqual(restored,{...counters,prepared:1,promotions:1,suspensions:1});
  assert.deepEqual(closed,{...restored,retainedBytes:0,discharged:1});
}

export function upgrade(sample,build){
  const predecessor=read(parent,'result').build;
  const fixture=read('prism','handoff');
  for(const key of ['modelKappa','weights','executableSha256'])assert.equal(sample[key],build[key]);
  assert.notEqual(predecessor.modelKappa,build.modelKappa);
  assert.equal(sample.first.modelKappa,predecessor.modelKappa);
  assert.equal(sample.stream.first.modelKappa,build.modelKappa);
  assert.equal(sample.stream.first.terminal,'[DONE]');
  for(const key of ['owner','history','template','root','binding','positions','cuts','bytes'])
    assert.deepEqual(sample.saved[key],sample.stream.saved[key]);
  for(const [trial,reference] of [[sample,fixture],[sample.stream,fixture.stream]]){
    const {saved,first,next}=trial;
    for(const stage of ['first','next']){
      for(const key of ['answer','scores','fresh','cached','generated'])
        assert.equal(trial[stage][key],reference[stage][key]);
      assert(trial[stage].startupMs>0&&trial[stage].elapsedMs>0);
    }
    assert.equal(next.modelKappa,build.modelKappa);
    assert(positive(saved.bytes)&&positive(saved.positions)&&saved.cuts.length);
    assert.equal(first.cached,0);
    assert.equal(saved.positions,first.fresh+first.generated-1);
    assert.equal(next.cached,saved.positions);
    assert.equal(next.fresh+next.cached,next.usage.prompt_tokens);
    assert.equal(next.scores,sample.next.scores);
    const prepared=trial===sample.stream;
    const {verification,settled}=next;
    assert.equal(verification.prepared+verification.inflight+verification.queued,Number(prepared));
    assert.equal(verification.verifiedBytes,saved.bytes*verification.prepared);
    assert.equal(settled.prepared,Number(prepared));
    assert(settled.verifiedBytes>=saved.bytes);
    if(verification.prepared)assert(settled.borrowedBytes>=saved.bytes);
  }
}

function packaged(file,build,expected){
  const [manifest,...parts]=readObjects(runtimeAsset(readFileSync(file),build).runtime);
  const {graph,entries}=JSON.parse(Buffer.from(manifest));
  assert.equal(graph,build.modelKappa);
  assert.equal(parts.length,entries.length);
  const ids=entries.flatMap((entry,i)=>entry.path==='bin/verify-stream'?[i]:[]);
  assert.equal(ids.length,1);
  assert.equal(entries[ids[0]].kappa,expected);
  assert.equal(kappa(parts[ids[0]]),expected);
}
export async function plan(dir,file){
  const {validation}=read(dir,'emission');
  const {build,teams}=read(dir,'result');
  assert(validation.complete&&validation.semanticValid&&!validation.contradictions.length);
  assert.equal(validation.modelKappa,build.modelKappa);
  const {modelKappa,...spec}=read(parent,'emission').validation.prismModel;
  const {runtime,execution}=spec.facets.desiredState;
  const expected=validation.prismModel.facets.desiredState.runtime.native.verifier;
  assert.notEqual(build.patchKappa,runtime.patchKappa);
  assert.notEqual(expected,runtime.native.verifier);
  runtime.patchKappa=build.patchKappa;
  runtime.native.verifier=expected;
  assert.equal(identity(spec),build.modelKappa);
  assert.deepEqual(validation.prismModel,{...spec,modelKappa:build.modelKappa});
  if(file)packaged(file,build,expected);
  assert.deepEqual(read(dir,'contractions').checks,read(parent,'contractions').checks);
  const sample=read(dir,'branches'),observed=read(dir,'barriers');
  const avoided=validate(sample,build);
  const steps=[];
  function step(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const base=step('linux-publication',await previous(parent));
  const implementation=step('proof-ownership',[build,delivery(dir),
    team(teams,execution.context.parallelSequences),source('native/witness/leases.mjs'),
    ...['prepare.mjs','parent.mjs','build.sh','qualify.sh','check.mjs','fixtures.mjs',
      'materialize.mjs','verify.mjs'].map(f=>source('tools/witness/'+f))],base);
  const leases=read(dir,'leases');
  witness(leases);
  const proof=step('generation',leases,implementation);
  const edges=barriers(observed);
  for(const id of observed.events)step(id,[implementation,id,edges[id]],...(edges[id].length?edges[id]:[implementation]));
  const retirement=read(dir,'retirement'),cleanup=read(dir,'cleanup');
  assert.deepEqual(retirement,{exitCallbackPending:true,lateSamples:0});
  assert.deepEqual(cleanup,{retained:2,remaining:0});
  const readers=readFileSync(join(dir,'readers.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(readers,[['a','b'],['b','a']].flatMap(reads=>
    ['joined-restore','restore'].map(kind=>({states:['extent','save'],reads,placements:[[kind,2]]}))));
  const lifetime=step('physical-lifetimes',[observed,readers,retirement,cleanup],proof,'peer');
  const migration=read(dir,'upgrade');
  upgrade(migration,build);
  const through=step('restart',[migration,source('tools/overlap/upgrade.mjs'),source('tools/handoff-trial.mjs')],lifetime);
  const root=step('numerical-root',sample.root,implementation);
  const claims=sample.joined.map((row,i)=>{
    const branch=step('consumer-'+i,row,root);
    const fresh=step('independent-'+i,sample.independent[i],implementation);
    return step('score-match-'+i,[row.input,row.score],branch,fresh);
  });
  step('execution',[sample,avoided,source('tools/cohort/trial.mjs')],through,...claims);
  return {action:'create',initialCredits:build.credits,steps};
}
export async function verify(dir){
  return check(await plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action,file]=process.argv.slice(2);
  if(action==='issue'){
    assert(file);
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,file)));
  }
  console.log(await verify(dir));
}
