import {predecessor} from '../settle/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {current} from '../continuous/check-site.mjs';
import {hash} from '../pins/lower.mjs';
import {verifyDelivery,embeddedWorker} from '../ready/verify.mjs';
import {prelude as original} from '../joins/lower.mjs';
import {verify as previous} from '../prices/verify.mjs';
import {verifySample,evaluate,timeline} from './observe.mjs';
import {compile} from './site.mjs';
import * as first from './first/lower.mjs';
import * as residual from './lower.mjs';
import parent from '../../prism/joins/lifecycle.json' with {type:'json'};
import authority from '../../prism/prices/equivalence.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function experiment(dir){
  const sample=read(dir,'lifecycle');
  const paired=Object.values(sample.binding.operand.telemetry.fields).includes('firstJobs');
  const trials=name=>paired?read(dir,name).concat(read(dir,'mirror-'+name)):read(dir,name);
  const generation=trials('generation'),prefill=trials('prefill');
  verifySample(sample);
  const selection=evaluate(sample,generation,prefill);
  const windows=rows=>rows.filter(row=>row.worker.workerSha256===selection.candidate).map(timeline);
  selection.intervals={generation:windows(generation),prefill:windows(prefill)};
  return {sample,generation,prefill,selection};
}

async function evidence(dir,pass,live,suffix){
  const inputs=experiment(dir);
  const {selection,sample}=inputs;
  const {binding,compiled,next}=await compile(pass);
  assert.deepEqual(sample.binding,binding);
  if(suffix!==undefined)assert.equal(hash(next+suffix),selection.candidate);
  const {stream,withdrawal,site}=await verifyDelivery(dir,live,sample,compiled,binding,
    pass.prelude,original,parent,['Incomplete delegated verification','Conflicting first-use grant']);
  for(const key of ['usage','text','request'])assert.deepEqual(stream[key],read('prism/joins','stream')[key]);
  return {...inputs,stream,withdrawal,site};
}

export async function plan(dir,live=false){
  const site=read(dir,'site');
  const child=join(dir,'residual');
  const {selection}=experiment(dir);
  const prefix=await original();
  // Reconstruct both candidate scripts against the same authenticated
  // suffix. A changed numerical image or worker payload fails admission.
  const scripts=Object.keys(site).filter(path=>path.endsWith('.js'));
  let suffix;
  if(live){
    assert.deepEqual(site,current());
    const worker=embeddedWorker(scripts.map(path=>readFileSync(path,'utf8')));
    assert.equal(hash(worker),selection.selected);
    const active=selection.promote?await first.prelude():prefix;
    assert(worker.startsWith(active));
    suffix=worker.slice(active.length);
    assert.equal(hash(prefix+suffix),parent.worker.workerSha256);
  }
  if(!selection.promote)assert.deepEqual(site,read('prism/joins','site'));
  const a=await evidence(child,residual,false,suffix);
  const b=await evidence(dir,first,live&&selection.promote,suffix);
  assert.deepEqual(a.site,b.site);
  assert.notEqual(a.selection.candidate,b.selection.candidate);
  const steps=[];
  function add(id,value,files,...requires){
    const inputs=files.map(path=>[path,predecessor(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const base=add('verified-browser',await previous('prism/prices',live&&!selection.promote),
    ['tools/prices/verify.mjs','prism/joins/lifecycle.json']);
  const graph=add('disclosed-ownership',parent.binding.operand.record,['prism/obligations/equations.json',
    'tools/pins/program.mjs','tools/pins/owner.mjs','tools/pins/ingress.mjs','src/prism/gather.mjs'],base);
  const reservations=add('authorized-grants',parent.binding.operand.prelude,['tools/ready/transport.mjs',
    'tools/ready/lower.mjs','tools/joins/lower.mjs','tools/pins/lanes.mjs','tools/pins/lane.mjs'],graph);
  const pending=add('outstanding-proofs',a.sample.binding,['tools/arrival/lower.mjs','tools/arrival/site.mjs'],reservations);
  const firstUse=add('first-use',b.sample.binding,['tools/arrival/first/lower.mjs','tools/arrival/first/site.mjs'],pending);
  const barrier=add('numerical-barrier',[a.sample,b.sample],['test/browser-arrival.test.mjs',
    'tools/arrival/suite.mjs','tools/arrival/first/suite.mjs','tools/arrival/first/observe.mjs'],firstUse);
  const delivery=add('independent-consumers',[a.withdrawal,b.withdrawal,a.stream,b.stream],
    ['tools/interleave/withdraw.mjs','tools/ready/stream.mjs','prism/fresh-request.json'],barrier);
  const timed=add('observed-costs',[a.generation,a.prefill,b.generation,b.prefill],['tools/arrival/measure.sh',
    'tools/arrival/trial.mjs','tools/arrival/first/trial.mjs','tools/arrival/first/mirror.mjs','tools/arrival/balance.sh','tools/pins/trial.mjs'],firstUse);
  const price=add('joint-clock',[a.selection,b.selection],['tools/joins/promote.mjs','tools/arrival/observe.mjs'],delivery,timed);
  add('selected-pages',site,['tools/arrival/verify.mjs','tools/arrival/qualify.sh','test/browser-arrival-receipt.test.mjs'],price);
  return {graph:{action:'create',initialCredits:authority.checkpoint.credits,steps},selection};
}

export async function verify(dir,live=false){
  const {graph,selection}=await plan(dir,live);
  assert.deepEqual(read(dir,'selection'),selection);
  assert.deepEqual(read(join(dir,'residual'),'selection'),experiment(join(dir,'residual')).selection);
  return check(graph,read(dir,'equivalence'));
}

async function seal(dir){
  for(const location of [dir,join(dir,'residual')]){
    writeRecord(join(location,'site.json'),current());
    writeRecord(join(location,'selection.json'),experiment(location).selection);
  }
  const {graph}=await plan(dir,true);
  const receipt=await issue(graph);
  console.log(check(graph,receipt));
  writeRecord(join(dir,'equivalence.json'),receipt);
}

if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='select'){
    const {selection}=experiment(dir);
    console.log(JSON.stringify(selection,null,2));
    // Preserve evidence for a refused package. Errors remain fatal and
    // must never be interpreted as a choice of the deployed image.
    if(!selection.promote){
      await seal(dir);
      process.exitCode=1;
    }
  }else if(action==='issue'){
    await seal(dir);
  }else console.log(await verify(dir,true));
}
