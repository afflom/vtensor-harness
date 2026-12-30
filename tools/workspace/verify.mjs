// The application guest establishes admission. These checks establish
// numerical delivery and the observed physical obligations independently.
import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {identity} from '../../src/prism/intent.mjs';
import {digest} from '../qualification.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {checkTeams} from './admission.mjs';

const read=(folder,name)=>JSON.parse(readFileSync(join(folder,name+'.json')));
const size=n=>Number.isSafeInteger(n)&&n>0;
const scores=rows=>rows.map(({input,output})=>[input,output]);
export function verify({cold,teams,reference,build}){
  for(const sample of [cold,teams]){
    assert.equal(sample.modelKappa,build.modelKappa);
    assert.equal(sample.weights,build.weights);
  }
  assert.equal(cold.executableSha256,build.executableSha256);
  assert.equal(teams.runtime,build.runtime);
  assert.equal(teams.checkpointKappa,build.checkpointKappa);
  checkTeams(teams);
  for(const mode of ['isolated','overlap'])assert.deepEqual(scores(teams[mode]),reference);
  const {minimum}=teams.workspace.initial;
  const pending=new Map(),committed=new Map();
  for(const row of teams.demands){
    const {owner,available,requested,granted,capacity,graph}=row;
    assert(Number.isSafeInteger(owner)&&owner>=0);
    if(requested!==undefined){
      assert(!pending.has(owner)&&size(available)&&size(requested)&&size(granted));
      assert.equal(granted,Math.min(available,requested));
      assert(granted>=minimum);
      pending.set(owner,granted);
    }else{
      assert(size(graph)&&graph>=minimum&&graph<=capacity);
      assert.equal(capacity,pending.get(owner));
      pending.delete(owner);
      if(!committed.has(owner))committed.set(owner,[]);
      committed.get(owner).push(graph);
    }
  }
  assert.equal(pending.size,0);
  assert.equal(committed.size,teams.overlap.length);
  for(const grants of committed.values()){
    assert.equal(grants[0],minimum);
    assert.equal(grants.at(-1),minimum);
  }
  const [first,again]=cold.runs;
  assert.equal(first.modelKappa,build.modelKappa);
  assert.equal(first.reused,false);
  assert(size(first.work.prefill)&&size(first.work.generated));
  for(const row of cold.runs){
    assert.equal(row.fulfillment.state,'Settled');
    assert.deepEqual(JSON.parse(row.content),{n:5});
  }
  assert.equal(again.reused,true);
  assert.equal(again.receiptKappa,first.receiptKappa);
  assert.deepEqual(again.work,{generated:0,prefill:0});
  for(const sample of cold.observations){
    assert(size(sample.max)&&size(sample.used)&&size(sample.capacity));
    assert.equal(sample.old,Math.max(0,sample.max-sample.used));
  }
  const underPressure=cold.observations.some(s=>s.old<minimum&&s.capacity>=minimum);
  return {underPressure,minimum,grants:[...committed.values()],freshMs:first.elapsedMs,reuseMs:again.elapsedMs-first.elapsedMs};
}

export function plan(data){
  const outcome=verify(data);
  const {cold,teams,build,reference}=data;
  const steps=[];
  function bind(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const product=bind('admitted-application',build);
  const pressure=bind('verification-charge',cold.observations,product);
  const activation=bind('startup',teams.workspace,product);
  const settled=bind('cold-fulfillment',cold.runs[0],pressure);
  const replay=bind('causal-reuse',cold.runs[1],settled);
  const obligations=bind('physical-reservations',teams.demands,activation);
  const delivery=teams.overlap.map((row,i)=>bind('consumer-'+i,row,obligations));
  const isolated=bind('isolated-execution',teams.isolated,...delivery);
  const equivalence=bind('numerical-agreement',reference,isolated,...delivery);
  bind('settlement',{outcome,observations:identity({cold,teams})},replay,equivalence);
  return {action:'create',initialCredits:build.credits,steps};
}

export function replay(dir){
  const record=read(dir,'result');
  const request=plan(record);
  check(request,read(dir,'receipt'));
  return verify(record);
}

if(import.meta.main){
  if(!process.argv[2])console.log(replay('prism/workspace-demand'));
  else{
    const tree=resolve(process.argv[2]),out=resolve(process.argv[3]);
    const graph=read(tree,'prism/harness-model'),flow=read(tree,'prism/flow');
    const executableSha256=await digest(join(tree,'.local/prism'));
    const runtime=execFileSync(process.execPath,['--input-type=module','-e',`
      import {readFileSync} from 'node:fs';
      import {gunzipSync} from 'node:zlib';
      import {kappa} from './node_modules/prism-code/src/blake3.mjs';
      import {modelKappa} from './src/prism/admission.mjs';
      import {patchSet} from './tools/release-contract.mjs';
      import graph from './prism/harness-model.json' with {type:'json'};
      if(graph.facets.desiredState.runtime.patchKappa!==patchSet()||modelKappa!==graph.modelKappa)
        throw Error('Changed native build');
      console.log(kappa(gunzipSync(readFileSync('.local/build/sea/host.uorc.gz'))));`],
      {cwd:tree,encoding:'utf8'}).trim();
    const control=read('prism','teams');
    const build={version:graph.version,modelKappa:graph.modelKappa,weights:control.weights,
      patchKappa:graph.facets.desiredState.runtime.patchKappa,credits:flow.checkpoint.credits,
      checkpointKappa:flow.checkpoint.checkpointKappa,executableSha256,runtime};
    const data={build,cold:read(out,'cold'),teams:read(out,'teams'),reference:scores(control.overlap)};
    const record=await issue(plan(data));
    writeRecord(join(out,'result.json'),data);
    writeRecord(join(out,'receipt.json'),record);
    console.log(replay(out));
  }
}
