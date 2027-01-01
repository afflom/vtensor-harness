import {predecessor as archivedInput} from '../linear-use/history.mjs';
import {predecessor} from '../settle/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {current} from '../continuous/check-site.mjs';
import {hash} from '../pins/lower.mjs';
import {relations} from './relations.mjs';
import {evaluate} from './promote.mjs';
import {verify as previous,verifyDelivery,embeddedWorker} from '../ready/verify.mjs';
import {verifySample as validate} from '../ready/observe.mjs';
import {prelude as prior} from '../ready/lower.mjs';
import {lower} from './site.mjs';
import {prelude} from './lower.mjs';
import {verifySample} from './observe.mjs';
import {compare} from './compare.mjs';
import parent from '../../prism/ready/lifecycle.json' with {type:'json'};
import authority from '../../prism/ready/equivalence.json' with {type:'json'};
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
export async function plan(dir,live=false){
  const {compiled,...binding}=await lower();
  const sample=read(dir,'lifecycle');
  verifySample(sample);
  assert.deepEqual(sample.binding,binding);
  const pairs=read(dir,'pairs'),cost=compare(pairs,sample);
  const prefill=read(dir,'prefill'),inputs=compare(prefill,sample,true,'prefill');
  const selection=evaluate(sample,pairs,prefill);
  assert.deepEqual(selection,read(dir,'selection'));
  const {stream,withdrawal,site}=await verifyDelivery(dir,live&&selection.promote,sample,compiled,binding,
    prelude,prior,parent,['Unbound route incidence','Incompatible projection grant','Invalid projection interval']);
  if(live&&!selection.promote){
    assert.deepEqual(site,current());
    assert.deepEqual(site,read('prism/ready','site'));
    const worker=embeddedWorker(Object.keys(site).filter(k=>k.endsWith('.js')).map(k=>readFileSync(k,'utf8')));
    const prefix=await prior();
    assert(worker.startsWith(prefix));
    assert.equal(hash(worker),selection.selected);
    assert.equal(hash(await prelude()+worker.slice(prefix.length)),selection.candidate);
  }
  const earlier=read(dir,'eager-lifecycle'),experiment=read(dir,'eager');
  const earlierStream=read(dir,'eager-stream');
  validate(earlier);
  assert.notEqual(earlier.worker.workerSha256,sample.worker.workerSha256);
  assert.notEqual(earlier.worker.workerSha256,parent.worker.workerSha256);
  assert.deepEqual(earlierStream.worker,earlier.worker);
  for(const key of ['wasmSha256','usage','text','request'])assert.deepEqual(earlierStream[key],stream[key],key);
  for(const [name,run] of Object.entries(sample.runs)){
    for(const field of ['routeMacs','routeCoefficients'])
      assert.equal(run.pins[field],earlier.runs[name].pins[field],field);
  }
  const eagerCost=compare(experiment,earlier,false);
  const unbound=read(dir,'unconstrained-lifecycle'),loads=read(dir,'unconstrained');
  verifySample(unbound);
  assert.notEqual(unbound.worker.workerSha256,sample.worker.workerSha256);
  const busyCost=compare(loads,unbound);
  const busyStream=read(dir,'unconstrained-stream');
  assert.deepEqual(busyStream.worker,unbound.worker);
  for(const key of ['wasmSha256','usage','text','request'])assert.deepEqual(busyStream[key],stream[key],key);
  const reserved=join(dir,'reserved');
  const training=Object.fromEntries(['lifecycle','pairs','prefill','selection','withdraw','stream'].map(key=>[key,read(reserved,key)]));
  const policy=relations();
  assert.deepEqual(evaluate(training.lifecycle,training.pairs,training.prefill),training.selection);
  assert.deepEqual(training.withdraw.worker,training.lifecycle.worker);
  assert.deepEqual(training.stream.worker,training.lifecycle.worker);
  for(const key of ['wasmSha256','usage','text','request'])assert.deepEqual(training.stream[key],stream[key],key);
  assert.equal(hash(await prelude('iife',null)),training.lifecycle.binding.operand.prelude);
  for(const row of [...training.pairs,...training.prefill]){
    if(row.worker.workerSha256!==training.selection.candidate)continue;
    if(training.lifecycle.activation.available===row.workers){
      assert.equal(row.pins.proveJoins,0);
      assert.equal(row.pins.concurrentProofJobs,0);
    }
  }
  for(const [edge,rows] of [['sibling',pairs],['suffix',prefill]]){
    for(const row of rows)if(row.worker.workerSha256===selection.candidate){
      assert.equal(row.pins.pricedJoins>0,policy[edge]);
      if(policy[edge]&&sample.activation.available===row.workers)assert.equal(row.pins.concurrentProofJobs,0);
    }
  }
  const steps=[];
  function add(id,value,files,...requires){
    const inputs=files.map(path=>[path,(path==='tools/ready/verify.mjs'?archivedInput:predecessor)(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const baseline=add('previous-ownership',await previous('prism/ready',live&&!selection.promote),
    ['tools/ready/verify.mjs','tools/joins/history.mjs','prism/joins/predecessor.json']);
  const demand=add('authorized-successor',binding.operand.record,['prism/obligations/equations.json',
    'tools/ready/transport.mjs','src/prism/route-frontier.mjs','src/prism/gather.mjs'],baseline);
  const evidence=add('isolated-edge-costs',{training,policy},['tools/joins/relations.mjs','tools/joins/fields.mjs'],demand);
  const schedule=add('critical-interval',binding.operand.prelude,['tools/ready/lower.mjs',
    'tools/joins/lower.mjs','src/prism/join-cost.mjs','test/browser-joins.test.mjs'],evidence);
  const owner=add('joined-publication',binding,['tools/ready/site.mjs','tools/joins/site.mjs',
    'test/browser-ready.test.mjs','tools/pins/ingress.mjs'],schedule);
  const inference=add('numerical-continuity',sample,['tools/ready/suite.mjs','tools/joins/suite.mjs',
    'tools/joins/observe.mjs'],owner);
  const delivery=add('chat-stream',stream,['tools/ready/stream.mjs','prism/fresh-request.json'],inference);
  const release=add('withdrawal',withdrawal,['tools/interleave/withdraw.mjs'],owner);
  const costs=add('request-comparison',{pairs,cost,prefill,inputs,earlier,experiment,eagerCost,earlierStream,unbound,loads,busyCost,busyStream},
    ['tools/joins/compare.mjs','tools/joins/trial.mjs','tools/pins/trial.mjs'],owner);
  const choice=add('request-latency',selection,['tools/joins/promote.mjs'],delivery,release,costs);
  add('selected-pages',site,['tools/joins/verify.mjs','tools/joins/qualify.sh','tools/joins/seal.sh',
    'test/delivery.test.mjs','test/pages.test.mjs'],choice);
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue'){
    writeRecord(join(dir,'selection.json'),evaluate(read(dir,'lifecycle'),read(dir,'pairs'),read(dir,'prefill')));
    writeRecord(join(dir,'site.json'),current());
    const graph=await plan(dir,true);
    const receipt=await issue(graph);
    console.log(check(graph,receipt));
    writeRecord(join(dir,'equivalence.json'),receipt);
  }else console.log(await verify(dir,true));
}
