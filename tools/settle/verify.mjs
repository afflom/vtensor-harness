import {predecessor as archivedInput} from '../linear-use/history.mjs';
import {checkPhases} from './check.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {current} from '../continuous/check-site.mjs';
import {hash} from '../pins/lower.mjs';
import {verifyDelivery,embeddedWorker} from '../ready/verify.mjs';
import {prelude as original} from '../joins/lower.mjs';
import {verify as previous} from '../view-owner/verify.mjs';
import {bind} from './confirm.mjs';
import {compile} from '../arrival/site.mjs';
import {plan as sourcePlan,transportSource} from '../critical/lower.mjs';
import * as pass from './lower.mjs';
import parent from '../../prism/joins/lifecycle.json' with {type:'json'};
import authority from '../../prism/view-owner/equivalence.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export const experiment=bind;
export async function plan(dir,live=false){
  const {sample,trials,selection}=experiment(dir);
  const {binding,compiled,next}=await compile(pass);
  assert.deepEqual(binding,sample.binding);
  const {stream,withdrawal,site}=await verifyDelivery(dir,live&&selection.promote,sample,compiled,binding,
    pass.prelude,original,parent,['Unbound transport receipt','Unbound proof result']);
  if(!selection.promote)assert.deepEqual(site,read('prism/joins','site'));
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
  const phases={control:read(dir,'control'),candidate:read(dir,'candidate')};
  const profiles=checkPhases(phases,parent,sample,suffix);
  for(const row of phases.candidate){
    const p=row.costs;
    assert(p.demandProofJobs>0&&p.demandProofJobs<=p.demandLeaves);
    assert(p.demandProofBytes>0&&p.demandProofBytes<=p.sourceBytes);
    assert(p.DemandPeerLast<=p.demandProofJobs);
  }
  for(const row of phases.control)assert.equal(row.costs.DemandPeerLast,0);
  const steps=[];
  function add(id,value,files,...requires){
    const inputs=files.map(path=>[path,archivedInput(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const baseline=add('admitted-browser',await previous('prism/view-owner'),['tools/view-owner/verify.mjs','prism/joins/lifecycle.json']);
  const obligation=add('source-obligation',sourcePlan,['prism/obligations/demand.mjs','tools/critical/lower.mjs',
    'tools/joins/lower.mjs','tools/joins/relations.mjs','src/prism/route-frontier.mjs','src/prism/join-cost.mjs'],baseline);
  const access=add('one-view-per-read',transportSource(),['tools/ready/transport.mjs','src/prism/gather.mjs',
    'tools/pins/resolve.mjs','tools/pins/owner.mjs','tools/pins/lower.mjs','tools/ready/lower.mjs'],obligation);
  const reader=add('coordinate-owner',pass.dispatch(),['tools/view-owner/lower.mjs','tools/settle/lower.mjs'],access);
  const proof=add('bound-proof-port',['lane.mjs','lanes.mjs'].map(pass.laneProgram),
    ['tools/pins/lane.mjs','tools/pins/lanes.mjs','test/browser-view-owner.test.mjs','test/browser-settle.test.mjs'],reader);
  const worker=add('verified-publication',binding,['tools/settle/site.mjs','tools/arrival/site.mjs','prism/verifier.json',
    'tools/pins/lanes.mjs','tools/pins/lane.mjs','test/browser-joins.test.mjs','test/browser-critical.test.mjs'],proof);
  const lifecycle=add('continuations',sample,['tools/settle/suite.mjs','tools/ready/suite.mjs','tools/joins/observe.mjs'],worker);
  const delivery=add('delivery',{stream,withdrawal},['tools/ready/stream.mjs','tools/interleave/withdraw.mjs'],lifecycle);
  const measured=add('fresh-requests',trials,['tools/settle/confirm.mjs','tools/settle/confirm.sh','tools/settle/trial.mjs','tools/settle/measure.sh','tools/arrival/trial.mjs',
    'tools/pins/trial.mjs','tools/probe-browser.mjs'],worker);
  const diagnostic=add('final-dependency',{phases,profiles},['tools/settle/profile.mjs','tools/settle/check.mjs','tools/critical/profile.mjs','tools/settle/probe.mjs','tools/settle/clock.mjs',
    'tools/critical/clock.mjs','tools/critical/check.mjs','tools/leaf-join/phase.mjs','tools/leaf-join/phase-run.mjs'],worker);
  const choice=add('request-clocks',selection,['tools/settle/observe.mjs','tools/view-owner/observe.mjs','tools/critical/observe.mjs','tools/pareto/account.mjs',
    'tools/strip/account.mjs','tools/joins/promote.mjs'],measured,delivery);
  const receipts=selection.promote?['tools/settle/history.mjs','tools/settle/archive.mjs',
    'tools/settle/seal.sh','prism/settle/predecessor.json','prism/settle/assets.json',
    ...Object.keys(read(dir,'predecessor')).sort()]:[];
  add('selected-pages',site,[...receipts,'tools/settle/verify.mjs','tools/settle/qualify.sh','test/browser-settle-receipt.test.mjs'],choice,diagnostic);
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
