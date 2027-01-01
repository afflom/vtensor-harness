import {predecessor as archivedInput} from '../linear-use/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {current} from '../continuous/check-site.mjs';
import {hash} from '../pins/lower.mjs';
import {verifyDelivery,embeddedWorker} from '../ready/verify.mjs';
import {verify as predecessor} from '../settle/verify.mjs';
import {prelude as baseline} from '../settle/lower.mjs';
import {compile} from '../arrival/site.mjs';
import {validate,intervals} from './check.mjs';
import {experiment} from './observe.mjs';
import * as pass from './lower.mjs';
import control from '../../prism/settle/lifecycle.json' with {type:'json'};
import authority from '../../prism/settle/equivalence.json' with {type:'json'};
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
export async function plan(dir,live=false){
  const {sample,rows,selection}=experiment(dir);
  const {compiled,binding,next}=await compile(pass);
  assert.deepEqual(binding,sample.binding);
  const {stream,withdrawal,site}=await verifyDelivery(dir,live&&selection.promote,sample,
    compiled,binding,pass.prelude,baseline,control,['Unbound proof result','Invalid proof source']);
  for(const field of ['usage','text','request'])assert.deepEqual(stream[field],read('prism/settle','stream')[field]);
  if(!selection.promote)assert.deepEqual(site,read('prism/settle','site'));
  let suffix;
  if(live){
    assert.deepEqual(site,current());
    const worker=embeddedWorker(Object.keys(site).filter(k=>k.endsWith('.js')).map(k=>readFileSync(k,'utf8')));
    const original=await baseline();
    const selected=selection.promote?next:original;
    assert(worker.startsWith(selected));
    suffix=worker.slice(selected.length);
    assert.equal(hash(original+suffix),selection.control);
    assert.equal(hash(next+suffix),selection.candidate);
    assert.equal(hash(worker),selection.selected);
  }
  const history=read(dir,'history');
  const diagnostic=await validate(history,control,suffix);
  const steps=[];
  function add(id,value,files,...requires){
    const sources=files.map(path=>[path,archivedInput(path)]);
    steps.push({id,requires,payloadKappa:identity({value,sources})});
    return id;
  }
  const prior=add('provider',await predecessor('prism/settle'),
    ['tools/settle/verify.mjs','tools/settle/lower.mjs','prism/settle/lifecycle.json']);
  const relation=add('source-support',pass.plan,
    ['prism/obligations/demand.mjs','tools/port-source/lower.mjs','prism/verifier.json'],prior);
  const ports=add('source-generation',['lanes.mjs','lane.mjs'].map(pass.laneProgram),
    ['test/browser-port-source.test.mjs','tools/ready/lower.mjs','tools/arrival/site.mjs'],relation);
  const engine=add('worker',binding,['tools/port-source/site.mjs','tools/port-source/suite.mjs'],ports);
  const lifecycle=add('causal-lease',sample,['tools/ready/suite.mjs','tools/settle/observe.mjs'],engine);
  const delivery=add('delivery',{stream,withdrawal},['tools/ready/stream.mjs','tools/interleave/withdraw.mjs'],lifecycle);
  const measurement=add('fresh-requests',rows,['tools/port-source/measure.sh','tools/port-source/trial.mjs',
    'tools/settle/trial.mjs','tools/arrival/trial.mjs','tools/pins/trial.mjs','tools/probe-browser.mjs'],engine);
  const evidence=add('source-distance',{diagnostic,history,intervals:history.map(intervals)},['tools/port-source/history-probe.mjs',
    'tools/port-source/check.mjs','tools/port-source/clock.mjs','tools/critical/clock.mjs','tools/leaf-join/phase.mjs','tools/port-source/probe.mjs','tools/leaf-join/phase-run.mjs'],engine);
  const price=add('complete-clocks',selection,['tools/port-source/observe.mjs','tools/critical/observe.mjs',
    'tools/joins/promote.mjs','tools/pareto/account.mjs'],measurement,delivery);
  add('delivery-image',site,['tools/port-source/verify.mjs','tools/port-source/qualify.sh',
    'test/browser-port-source-receipt.test.mjs'],price,evidence);
  return {graph:{action:'create',initialCredits:authority.checkpoint.credits,steps},selection};
}
export async function verify(dir,live=false){
  const {graph,selection}=await plan(dir,live);
  assert.deepEqual(selection,read(dir,'selection'));
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue'){
    writeRecord(join(dir,'site.json'),current());
    const {graph,selection}=await plan(dir,true);
    const receipt=await issue(graph);
    console.log(check(graph,receipt));
    writeRecord(join(dir,'selection.json'),selection);
    writeRecord(join(dir,'equivalence.json'),receipt);
  }else console.log(await verify(dir,true));
}
