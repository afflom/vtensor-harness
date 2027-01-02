import assert from 'node:assert/strict';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {address} from '../../src/prism/admission.mjs';
import {encodeHost} from '../../src/prism/provider.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {occupancy,endpoint} from '../../prism/obligations/occupancy.mjs';
import {block,price,verify} from './verify.mjs';
import {read,graph,sources} from '../headers/verify.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {validate} from '../extent-team/catalog.mjs';
import {verifyBundle} from '../image/replay.mjs';
import harness from '../../prism/harness-model.json' with {type:'json'};
import fixed from '../../prism/extent-team/catalog.json' with {type:'json'};
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import directory from '../../prism/loader/catalog.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import stream from '../../prism/volume/stream.json' with {type:'json'};
import project from '../../prism/offline/project.json' with {type:'json'};

const cost=Function('return '+occupancy().source)();
const arms=['control','candidate'];
const preflight=validate(fixed).reduce((n,r)=>n+r.bytes,0);
export function audit(r,arm,task,binding){
  assert(arms.includes(arm)&&['prefill','stream'].includes(task));
  assert.equal(r.arm,arm);
  assert.equal(r.task,task);
  assert.equal(r.binding,identity(binding));
  assert.equal(r.volume,true);
  assert.equal(r.unconfirmed,0);
  assert.equal(r.joint,0);
  assert.equal(r.loaderBytes,directory.delivered);
  assert.equal(r.preflight,preflight);
  assert.equal(r.routing,model.geometry.expert_used_count);
  const {target,available,workers,providerKappa,modelKappa,weights,surface,...resources}=prior.activation;
  assert.equal(r.available,available);
  const width=arm==='control'?workers:endpoint(cost,available,r.routing,workers);
  assert.equal(r.workers,width);
  const options={...resources.options,n_threads:width};
  const base=address({api:harness.facets.api.browser.uri,resources:{...resources,options}});
  assert.equal(r.provider,kappa(encodeHost([modelKappa,weights,base],available,width)));
  const [active,peers,offered,excess]=cost(width,r.routing,1,available);
  const c=r.counters;
  for(const n of Object.values(c))assert(Number.isSafeInteger(n)&&n>=0);
  assert.equal(c.proofLanes,peers);
  assert.equal(c.proofReturns,c.proofTransfers);
  assert.equal(c.operandPins,c.operandDrains);
  assert(c.poolPeakBytes<=c.poolCapacityBytes);
  assert(c.concurrentProofJobs+c.demandProofJobs<=c.proofJobs);
  assert(c.routeMacs>0&&c.transportColumns>0&&r.sourceBytes>0&&r.runtimePeakBytes>0);
  if(task==='prefill'){
    for(const key of ['usage','scores'])assert.deepEqual(r[key],prior.runs.prefill[key]);
    for(const key of ['routeMacs','routeCoefficients','transportColumns'])assert.equal(c[key],prior.runs.prefill.pins[key]);
  }else{
    for(const key of ['usage','text'])assert.deepEqual(r[key],stream[key]);
  }
  return {width,active,peers,offered,excess};
}
export function history(rows){
  assert.deepEqual(Object.keys(rows).sort(),Object.keys(prior.runs).sort());
  for(const [id,r] of Object.entries(rows)){
    const oracle=prior.runs[id];
    for(const k of ['usage','scores'])assert.deepEqual(r[k],oracle[k]);
    assert.equal(r.routeMacs,oracle.pins.routeMacs);
    assert.equal(r.columns,oracle.pins.transportColumns);
    assert(Number.isSafeInteger(r.sourceBytes)&&r.sourceBytes>=0);
    if(!oracle.sourceBytes)assert.equal(r.sourceBytes,0);
  }
}
export async function settle(dir,action){
  const protocol=await verify(dir);
  const first=block(dir,'first'),reverse=block(dir,'reverse');
  const decision=price(first,reverse);
  const binding=read(dir,'binding'),projection=read(dir,'projection');
  assert.deepEqual(projection,project);
  const gap=read(dir,'candidate-gap'),damage=read(dir,'candidate-damage');
  assert.deepEqual(gap,read('prism/headers','gap'));
  assert.deepEqual(damage,read('prism/headers','damage'));
  const results=arms.map(arm=>{
    const prefill=read(dir,arm+'-prefill'),generation=read(dir,arm+'-stream'),lifecycle=read(dir,arm+'-lifecycle');
    const grant=audit(prefill,arm,'prefill',binding);
    assert.deepEqual(audit(generation,arm,'stream',binding),grant);
    history(lifecycle);
    return {grant,prefill,generation,lifecycle};
  });
  for(const key of ['routeMacs','routeCoefficients','transportColumns'])
    assert.equal(results[0].generation.counters[key],results[1].generation.counters[key]);
  const code=sources(['tools/occupancy/settle.mjs','tools/occupancy/qualify.sh',
    'tools/image/stream.mjs','tools/image/stream-check.mjs','test/browser-stream-image.test.mjs',
    'test/browser-occupancy.test.mjs','src/prism/provider.mjs','src/prism/admission.mjs']);
  const plan=graph([
    ['projection',[],{code,projection,parent:await verifyBundle('prism/offline')}],
    ['teams',[],{binding,grants:results.map(r=>r.grant)}],
    ['integrity',['projection','teams'],{gap,damage}],
    ['arithmetic',['integrity'],results],
    ['protocol',['teams'],protocol],
    ['offline',['protocol','arithmetic'],{first,reverse}],
    ['decision',['offline'],decision]
  ]);
  if(action==='issue'){
    writeRecord(join(dir,'equivalence.json'),await issue(plan));
    writeRecord(join(dir,'decision.json'),decision);
  }
  assert.deepEqual(read(dir,'decision'),decision);
  return check(plan,read(dir,'equivalence'));
}
if(import.meta.main)console.log(await settle(...process.argv.slice(2)));
