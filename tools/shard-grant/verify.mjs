import {source,measurementSite} from '../package-source/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {verifyDelivery,embeddedWorker} from '../ready/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {hash} from '../pins/lower.mjs';

import {compile} from './site.mjs';
import baseline from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import {envelope,validate} from '../visit-price/receipt.mjs';
import {plan as domain} from '../critical/lower.mjs';

import * as pass from './lower.mjs';
import {measure,replay} from './prices.mjs';
import {witness} from './observe.mjs';
import {bind,validate as validateProtocol} from './confirm.mjs';

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function sourceDigest(){
  const sources=[
    'prism/obligations/shard-grant.mjs','prism/obligations/family-grant.mjs','tools/family-grant/views.mjs','tools/family-grant/observe.mjs','tools/family-grant/lower.mjs','tools/visit-price/receipt.mjs',
    'test/browser-shard-grant.test.mjs','test/browser-shard-grant-receipt.test.mjs',
    ...['prices.mjs','confirm.mjs','confirm.sh','lower.mjs','measure.sh','observe.mjs','qualify.sh','report.mjs',
        'views.mjs','../proof-grant/lower.mjs','site.mjs','suite.mjs','trial.mjs','verify.mjs'].map(name=>'tools/shard-grant/'+name)
  ].map(path=>[path,source(path)]);
  return identity({sources,program:pass.derive(),checks:witness(),dispatch:pass.dispatch(),
    owner:pass.laneProgram('lanes.mjs'),service:pass.laneProgram('lane.mjs')});
}
function delivery(site,worker,prices){
  const decision=replay(prices);
  assert.equal(worker.workerSha256,decision.selected);
  return identity({site,worker,wasm:baseline.wasmSha256,prices,decision});
}
function confirmSeal(dir){
  return check(validateProtocol(read(dir,'protocol-graph')),read(dir,'protocol'));
}
function address(value,files){
  const sources=files.map(file=>[file,identity(readFileSync(file,'utf8'))]);
  return identity({value,sources});
}
function contract(program){
  const payloads={};
  const add=(id,value,files)=>{payloads[id]=address(value,files);};
  add('capacity',{ports:pass.laneProgram('lanes.mjs'),service:pass.laneProgram('lane.mjs')},
    ['prism/obligations/support.mjs','tools/pins/lanes.mjs','tools/pins/lane.mjs','tools/settle/lower.mjs']);
  add('visits',{program,checks:witness()},['prism/obligations/shard-grant.mjs','prism/obligations/family-grant.mjs','tools/family-grant/views.mjs','tools/family-grant/observe.mjs','tools/family-grant/lower.mjs','tools/shard-grant/lower.mjs',
    'tools/cut-price/lower.mjs','prism/obligations/overlap.mjs','src/prism/executable.mjs','src/prism/gather.mjs']);
  return payloads;
}
export function publicVerify(dir){
  const graph=validate(read(dir,'graph'));
  for(const [id,digest] of Object.entries({source:sourceDigest(),...contract(pass.derive())}))
    assert.equal(graph.steps.find(s=>s.id===id).payloadKappa,digest);
  assert.equal(graph.steps.find(s=>s.id==='fresh').payloadKappa,confirmSeal(dir));
  assert.equal(graph.steps.find(s=>s.id==='delivery').payloadKappa,delivery(measurementSite(),read('prism','worker'),read(dir,'prices')));
  return check(graph,read(dir,'equivalence'));
}
export async function plan(dir,live=false){
  const {publicVerify:predecessor}=await import('../visit-price/verify.mjs');
  const {prelude:prior}=await import('../settle/lower.mjs');
  const sample=read(dir,'lifecycle');
  const {binding,compiled,next}=await compile(pass);
  assert.deepEqual(binding,sample.binding);
  const emission=read(dir,'emission');
  const program=pass.derive(emission);
  assert.deepEqual(program,pass.derive());
  const selection=bind(dir);
  assert.equal(selection.commitment,confirmSeal(dir));
  const {stream,withdrawal,site}=await verifyDelivery(dir,live&&selection.promote,sample,compiled,binding,
    pass.prelude,prior,baseline,['Unbound transport receipt','Unbound proof result']);
  for(const key of ['usage','text','request'])assert.deepEqual(stream[key],read('prism/linear-use','stream')[key]);
  if(!selection.promote)assert.deepEqual(site,read('prism/linear-use','site'));
  if(live){
    assert.deepEqual(current(),site);
    const worker=embeddedWorker(Object.keys(site).filter(k=>k.endsWith('.js')).map(k=>readFileSync(k,'utf8')));
    const control=await prior(),active=selection.promote?next:control;
    assert(worker.startsWith(active));
    const tail=worker.slice(active.length);
    assert.equal(hash(control+tail),selection.control);
    assert.equal(hash(next+tail),selection.candidate);
    assert.equal(hash(worker),selection.selected);
  }
  const payloads={source:sourceDigest()};
  const add=(id,value,files)=>{payloads[id]=address(value,files);};
  Object.assign(payloads,contract(program));
  add('provider',{baseline,seal:await predecessor('prism/visit-price')},['tools/visit-price/verify.mjs','tools/settle/lower.mjs']);
  add('frontier',{domain,emission},['tools/critical/lower.mjs','tools/frontier/verify.mjs']);
  add('dispatch',{binding,dispatch:pass.dispatch(),worker:sample.worker},
    ['tools/shard-grant/site.mjs','tools/arrival/site.mjs','src/prism/join-cost.mjs','src/prism/route-frontier.mjs']);
  add('lifecycle',{sample,withdrawal,stream},
    ['tools/shard-grant/suite.mjs','tools/ready/suite.mjs','tools/ready/stream.mjs','tools/interleave/withdraw.mjs']);
  payloads.fresh=selection.commitment;
  const confirmation=Object.fromEntries(['generation','prefill'].map(task=>[task,read(join(dir,'confirmation'),task)]));
  add('comparison',{selection,confirmation},
    ['tools/shard-grant/confirm.mjs','tools/shard-grant/confirm.sh','tools/shard-grant/trial.mjs',
     'tools/shard-grant/measure.sh','tools/pins/trial.mjs','tools/settle/trial.mjs',
     'tools/arrival/trial.mjs','tools/probe-browser.mjs',
     'tools/critical/observe.mjs','tools/settle/observe.mjs','tools/column-domain/settle.mjs','tools/column-domain/resolve.mjs',
      'bare-metal/context/system/algebra.mjs','prism/obligations/resolution.mjs','tools/visit-price/observe.mjs','tools/cut-price/observe.mjs','tools/shard-grant/observe.mjs']);
  const original=Object.fromEntries(Object.keys(confirmation).map(k=>[k,read(dir,k)]));
  const prices=measure(selection.control,selection.candidate,original,confirmation);
  const {independentGate,combinedGate,selected}=replay(prices);
  assert.deepEqual(independentGate,selection.independent.gate);
  assert.deepEqual(combinedGate,selection.combined.gate);
  assert.equal(selected,selection.selected);
  payloads.delivery=delivery(site,selection.promote?sample.worker:baseline.worker,prices);
  return {graph:envelope(payloads),selection,prices};
}
export async function verify(dir,live=false){
  const {graph,selection,prices}=await plan(dir,live);
  assert.deepEqual(prices,read(dir,'prices'));
  assert.deepEqual(graph,read(dir,'graph'));
  assert.deepEqual(read(dir,'selection'),selection);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='public')console.log(publicVerify(dir));
  else if(action==='prepare'){
    writeRecord(join(dir,'site.json'),current());
    const {graph,selection,prices}=await plan(dir,true);
    writeRecord(join(dir,'prices.json'),prices);
    writeRecord(join(dir,'graph.json'),graph);
    writeRecord(join(dir,'selection.json'),selection);
  }else console.log(await verify(dir,true));
}
