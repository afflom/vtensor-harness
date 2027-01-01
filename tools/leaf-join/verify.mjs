import {predecessor} from '../settle/history.mjs';
import {checkPhases} from './compare-phases.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {current} from '../continuous/check-site.mjs';
import {hash} from '../pins/lower.mjs';
import {verifyDelivery,embeddedWorker} from '../ready/verify.mjs';
import {prelude as original} from '../joins/lower.mjs';
import {verify as previous} from '../direct/verify.mjs';
import {verifySample,evaluate} from './observe.mjs';
import {compile} from '../arrival/site.mjs';
import * as pass from './lower.mjs';
import parent from '../../prism/joins/lifecycle.json' with {type:'json'};
import authority from '../../prism/direct/equivalence.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function experiment(dir){
  const sample=read(dir,'lifecycle');
  verifySample(sample);
  const trials={generation:read(dir,'generation'),prefill:read(dir,'prefill')};
  const selection=evaluate(sample,trials);
  return {sample,trials,selection};
}
export async function plan(dir,live=false){
  const {sample,trials,selection}=experiment(dir);
  const {binding,compiled,next}=await compile(pass);
  assert.deepEqual(binding,sample.binding);
  const {stream,withdrawal,site}=await verifyDelivery(dir,live&&selection.promote,sample,compiled,binding,
    pass.prelude,original,parent,['Unsettled operand writer','Unpublished proof','Invalid physical receipt','Unbound current grant']);
  if(!selection.promote)assert.deepEqual(site,read('prism/direct','site'));
  let suffix;
  if(live){
    assert.deepEqual(site,current());
    const worker=embeddedWorker(Object.keys(site).filter(k=>k.endsWith('.js')).map(k=>readFileSync(k,'utf8')));
    const prior=await original();
    const deployed=selection.promote?next:prior;
    assert(worker.startsWith(deployed));
    suffix=worker.slice(deployed.length);
    assert.equal(hash(prior+suffix),selection.control);
    assert.equal(hash(next+suffix),selection.candidate);
    assert.equal(hash(worker),selection.selected);
  }
  for(const key of ['usage','text','request'])assert.deepEqual(stream[key],read('prism/joins','stream')[key]);
  const phases=read(dir,'phases');
  const profiles=checkPhases(phases,parent,sample,suffix);
  const steps=[];
  function add(id,value,files,...requires){
    const inputs=files.map(path=>[path,predecessor(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const baseline=add('admitted-browser',await previous('prism/direct'),['tools/direct/verify.mjs','prism/joins/lifecycle.json']);
  const grant=add('exclusive-grant',pass.plan,['tools/leaf-join/definition.mjs','tools/leaf-join/contract.mjs','tools/direct/definition.mjs','tools/direct/transaction.mjs',
    'tools/direct/shared.mjs','tools/direct/port.mjs','prism/obligations/demand.mjs',
    'tools/pins/lanes.mjs','tools/pins/lane.mjs','tools/ready/lower.mjs'],baseline);
  const reader=add('read-verify',identity(pass.lane),['prism/verifier.json','src/prism/payload.mjs'],grant);
  const host=add('admit-receipt',identity(pass.owner),['tools/pins/ingress.mjs','tools/pins/owner.mjs',
    'src/prism/residency.mjs','src/prism/placement.mjs','src/prism/gather.mjs','tools/ready/transport.mjs',
    'src/prism/route-frontier.mjs','tools/joins/lower.mjs'],grant);
  const schedule=add('leaf-joins',identity(pass.transport),['tools/leaf-join/frontier.mjs','tools/direct/lower.mjs'],reader,host);
  const worker=add('publish-views',binding,['tools/leaf-join/lower.mjs','tools/leaf-join/site.mjs','tools/arrival/site.mjs',
    'test/browser-leaf-join.test.mjs'],schedule);
  const lifecycle=add('continuations',sample,['tools/leaf-join/suite.mjs','tools/ready/suite.mjs'],worker);
  const delivery=add('delivery',{stream,withdrawal},['tools/ready/stream.mjs','tools/interleave/withdraw.mjs'],lifecycle);
  const measured=add('fresh-requests',trials,['tools/leaf-join/trial.mjs','tools/leaf-join/measure.sh','tools/arrival/trial.mjs',
    'tools/pins/trial.mjs','tools/probe-browser.mjs'],worker);
  const diagnostic=add('observed-publication',{phases,profiles},['tools/leaf-join/profile.mjs','tools/leaf-join/phase.mjs',
    'tools/leaf-join/phase-run.mjs','tools/leaf-join/phase-build.sh','tools/leaf-join/compare-phases.mjs'],worker);
  const choice=add('request-clocks',selection,['tools/leaf-join/observe.mjs','tools/direct/observe.mjs','tools/joins/promote.mjs'],measured,delivery);
  add('selected-pages',site,['tools/leaf-join/verify.mjs','tools/leaf-join/qualify.sh','test/browser-leaf-join-receipt.test.mjs'],choice,diagnostic);
  return {graph:{action:'create',initialCredits:authority.checkpoint.credits,steps},selection};
}
export async function verify(dir,live=false){
  const {graph,selection}=await plan(dir,live);
  assert.deepEqual(read(dir,'selection'),selection);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='select'){
    const {selection}=experiment(dir);
    console.log(JSON.stringify(selection,null,2));
    if(!selection.promote)process.exitCode=1;
  }else if(action==='issue'){
    writeRecord(join(dir,'site.json'),current());
    const {graph,selection}=await plan(dir,true);
    const receipt=await issue(graph);
    console.log(check(graph,receipt));
    writeRecord(join(dir,'selection.json'),selection);
    writeRecord(join(dir,'equivalence.json'),receipt);
  }else console.log(await verify(dir,true));
}
