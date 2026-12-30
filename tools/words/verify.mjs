// Close the computation and delivery obligations independently. The Console
// verifies ordering and identities. The executable checks equality locally.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {replay} from '../workspace/verify.mjs';
import trunk from '../../prism/trunk.json' with {type:'json'};
import prior from '../../prism/workspace-demand/active/result.json' with {type:'json'};
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
export function plan(dir,checks){
  const run=read(dir,'result'),{build,teams}=run;
  const emission=read(dir,'emission'),flow=read(dir,'flow');
  const model=emission.validation.prismModel;
  assert.equal(model.modelKappa,build.modelKappa);
  assert.equal(model.facets.desiredState.runtime.patchKappa,build.patchKappa);
  assert.equal(flow.checkpoint.checkpointKappa,build.checkpointKappa);
  assert.equal(build.weights,trunk.root);
  assert.deepEqual(run.reference,prior.reference);
  const {d,heads,top}=trunk.parameters.attention;
  assert.equal(checks.length,2);
  assert.equal(new Set(checks.map(x=>x.storage)).size,checks.length);
  for(const check of checks){
    assert.equal(check.width,d);
    assert.equal(check.rows,heads*top);
    assert.equal(check.patterns,2**(Uint16Array.BYTES_PER_ELEMENT*8));
    assert(check.lengths>d&&check.wallNs.length===4&&check.wallNs.every(n=>Number.isSafeInteger(n)&&n>0));
  }
  const {schedule}=model.facets.desiredState.execution;
  const {operators,waits}=schedule.partition;
  const keys=[...operators,...waits].sort();
  for(const row of [...teams.overlap,...teams.isolated]){
    assert.equal(row.graphs,row.work.length);
    for(const graph of row.work){
      assert.deepEqual(Object.keys(graph).sort(),keys);
      assert(Object.values(graph).every(n=>Number.isSafeInteger(n)&&n>=0));
    }
  }
  const steps=[];
  function bind(id,value,...requires){steps.push({id,payloadKappa:identity(value),requires});return id;}
  const source=bind('parent-execution',prior.build);
  const alphabet=bind('exhaustive-storage-equivalence',checks,source);
  const fold=bind('ordered-key-contraction',{backend:schedule.routed.backend,build},alphabet);
  const admission=bind('native-activation',{emission,flow},fold);
  const observations=bind('isolated-and-concurrent-delivery',{run,receipt:read(dir,'receipt')},admission);
  bind('settled-evidence',replay(dir),observations);
  return {action:'create',initialCredits:build.credits,steps};
}
export function verify(dir){
  const proof=read(dir,'contractions');
  return check(plan(dir,proof.checks),proof.receipt);
}
if(import.meta.main){
  const [dir,source]=process.argv.slice(2);
  if(source){
    const checks=readFileSync(source,'utf8').trim().split('\n').map(s=>JSON.parse(s));
    const receipt=await issue(plan(dir,checks));
    writeRecord(join(dir,'contractions.json'),{checks,receipt});
  }
  console.log(verify(dir));
}
