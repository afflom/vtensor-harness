// Bind the verified predecessor, the actual production lowering, numerical
// outcomes, storage barriers and release qualification as distinct evidence.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as previous,validate} from '../cohort/verify.mjs';
import {verify as delivery} from '../continuity/verify.mjs';
import {validate as team} from '../readiness/verify.mjs';
const parent='prism/cohort';
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const source=name=>identity(readFileSync('tools/'+name,'utf8'));

export function barriers({events,publishers,writes,receipts}){
  assert.equal(publishers,3);
  assert.equal(writes,2);
  assert.equal(receipts,writes);
  const after={
    'save-open':[],outside:['save-open'],mismatch:['save-open'],
    withdrawn:['save-open'],saved:['outside','mismatch','withdrawn'],live:['saved'],'hash-open':['saved'],
    'proof-released':['hash-open','live'],'peer-restore':['proof-released'],
    peer:['peer-restore']
  };
  assert.deepEqual([...events].sort(),Object.keys(after).sort());
  for(const event of events)for(const dep of after[event])
    assert(events.indexOf(event)>events.indexOf(dep),event);
  return after;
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
  for(const [{saved,first,next},reference] of [[sample,fixture],[sample.stream,fixture.stream]]){
    for(const key of ['scores','fresh','cached','generated']){
      assert.equal(first[key],reference.first[key]);
      assert.equal(next[key],reference.next[key]);
    }
    assert.equal(next.modelKappa,build.modelKappa);
    assert(saved.bytes>0&&saved.positions>0&&saved.cuts.length);
    assert.equal(first.cached,0);
    assert.equal(saved.positions,first.fresh+first.generated-1);
    assert.equal(next.cached,saved.positions);
    assert.equal(next.fresh+next.cached,next.usage.prompt_tokens);
    assert.equal(next.answer,fixture.next.answer);
    assert.equal(first.answer,fixture.first.answer);
    assert.equal(next.scores,sample.next.scores);
    for(const result of [first,next]){
      assert.match(result.scores,/^blake3:[0-9a-f]{64}$/);
      assert(result.startupMs>0&&result.elapsedMs>0);
    }
  }
}

export async function plan(dir){
  const {validation}=read(dir,'emission');
  const {build,teams}=read(dir,'result');
  assert(validation.complete&&validation.semanticValid&&!validation.contradictions.length);
  assert.equal(validation.modelKappa,build.modelKappa);
  const {modelKappa,...spec}=read(parent,'emission').validation.prismModel;
  const {runtime,execution}=spec.facets.desiredState;
  assert.notEqual(build.patchKappa,runtime.patchKappa);
  runtime.patchKappa=build.patchKappa;
  assert.equal(identity(spec),build.modelKappa);
  assert.deepEqual(validation.prismModel,{...spec,modelKappa:build.modelKappa});
  assert.deepEqual(read(dir,'contractions').checks,read(parent,'contractions').checks);
  const sample=read(dir,'branches'),observed=read(dir,'barriers');
  const after=read(dir,'retirement'),before=read(dir,'control');
  assert.deepEqual(before,{exitCallbackPending:true,lateSamples:1});
  assert.deepEqual(after,{exitCallbackPending:true,lateSamples:0});
  const avoided=validate(sample,build);
  const steps=[];
  function step(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const base=step('linux-cohort',await previous(parent));
  const implementation=step('placement',[build,delivery(dir),
    team(teams,execution.context.parallelSequences),...['prepare.mjs','parent.mjs','build.sh',
    'package.sh','qualify.sh','check.mjs','readers.mjs','materialize.mjs'].map(f=>source('overlap/'+f))],base);
  const edges=barriers(observed);
  for(const id of observed.events)step(id,[implementation,id,edges[id]],...(edges[id].length?edges[id]:[implementation]));
  const retirement=step('retire-measurement',[before,after,source('overlap/retirement.mjs')],implementation);
  const cleanup=read(dir,'cleanup');
  assert.deepEqual(cleanup,{retained:2,remaining:0});
  const revoke=step('interrupted-revocation',[source('overlap/cleanup.mjs'),cleanup],implementation);
  const lifetime=step('physical-lifetimes',observed,'peer',retirement,revoke);
  const migration=read(dir,'upgrade');
  upgrade(migration,build);
  const through=step('restart',[migration,source('overlap/upgrade.mjs'),source('handoff-trial.mjs')],lifetime);
  const root=step('numerical-root',sample.root,implementation);
  const claims=sample.joined.map((row,i)=>{
    const branch=step('consumer-'+i,row,root);
    const fresh=step('independent-'+i,sample.independent[i],implementation);
    return step('score-match-'+i,[row.input,row.score],branch,fresh);
  });
  step('execution',[sample,avoided,source('cohort/trial.mjs'),source('overlap/verify.mjs')],through,...claims);
  return {action:'create',initialCredits:build.credits,steps};
}
export async function verify(dir){
  return check(await plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue')writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir)));
  console.log(await verify(dir));
}
