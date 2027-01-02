import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {admit} from './admit.mjs';
const {seal}=await import('../graph-cost/protocol.mjs');
import {graph,sources,read} from '../headers/verify.mjs';
const {phases,clocks,tasks}=await import('../proof-owner/protocol.mjs');
import {verifyPins} from '../pins/sample.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import original from '../../prism/shell/compiled.json' with {type:'json'};
const {compile}=await import('./site.mjs');
const {verifyHeld}=await import('../volume-grant/held.mjs');
const {history}=await import('../occupancy/settle.mjs');
const {block,price}=await import('../occupancy/verify.mjs');
const {realize}=await import('../column-loan/verify.mjs');
const {compare}=await import('./price.mjs');

const inputs=['tools/shell/build.sh','tools/shell/compile.mjs','tools/headers/site.sh',
  'tools/volume-grant/held.mjs','tools/volume-grant/probe.mjs','tools/image-grant/probe.mjs',
  'tools/cover/trial.mjs','tools/cover/withdraw.mjs','tools/pins/withdraw.mjs','tools/interleave/withdraw.mjs',
  'tools/occupancy/probe.mjs','tools/occupancy/measure.py','tools/occupancy/settle.mjs',
  'tools/headers/trial.mjs','tools/headers/verify.mjs','tools/package-source/chat.mjs',
  'tools/package-source/verify.mjs','tools/probe-browser.mjs','tools/proof-owner/protocol.mjs',
  'tools/column-loan/build.sh','tools/column-loan/verify.mjs','tools/graph-cost/protocol.mjs',
  'test/browser-activation-join.test.mjs',
  ...['site.mjs','probe.mjs','withdraw.mjs','arm.mjs','price.mjs','verify.mjs','qualify.sh','build.sh','measure.sh']
    .map(k=>'tools/activation-join/'+k)];

export const launches=Object.keys(phases).flatMap(phase=>tasks.flatMap(task=>
  phases[phase].map(arm=>[phase,arm,task].join('-'))));
const orders={first:['control','candidate','candidate','control'],reverse:['candidate','control','control','candidate']};
export const sessions=Object.entries(orders).flatMap(([k,order])=>order.flatMap((_,i)=>[k+'-'+i,k+'-'+i+'.usage']));

export function integrity(dir,owner){
  const held=verifyHeld(read(dir,'held'),owner);
  const lifecycle=read(dir,'lifecycle');
  history(lifecycle);
  const faults=['missing','damage','gap'].map(k=>{
    const result=read(dir,k);
    assert.deepEqual(result,read('prism/cover',k));
    return result;
  });
  const cancellation=read(dir,'withdraw');
  assert.equal(cancellation.aborted,true);
  assert.equal(cancellation.queued,'AbortError');
  assert.equal(cancellation.outcome,'cancelled');
  assert.equal(cancellation.wasmSha256,owner.wasm);
  assert.deepEqual(cancellation.worker,owner.worker);
  for(const k of ['usage','scores'])assert.deepEqual(cancellation[k],prior.runs.cold[k]);
  for(const r of [cancellation.withdrawn,cancellation.survivor]){
    verifyPins(r);
    assert(r.operandPins>0);
  }
  return {held,lifecycle,faults,cancellation};
}

function compareBinary(dir,arm,expected,app){
  const file=join(dir,'..',arm,'esm/wasm/wllama.wasm');
  const hash=createHash('sha256').update(readFileSync(file)).digest();
  assert.equal(hash.toString('hex'),expected);
  const service=readFileSync(join(dir,'..',app,'service-worker.js'),'utf8');
  const manifest=JSON.parse(service.slice(service.indexOf('=')+1,service.indexOf('\n')-1));
  const match=manifest.direct.filter(d=>d.integrity==='sha256-'+hash.toString('base64'));
  assert.equal(match.length,1);
  assert.deepEqual(readFileSync(join(dir,'..',app,match[0].path)),readFileSync(file));
  return manifest.address;
}

async function protocol(dir,publish,platform){
  const permission=await admit(undefined,platform);
  const {binding:owner,positions}=await compile();
  assert.deepEqual(owner,read(dir,'owner'));
  assert.equal(owner.wasm,read('prism/column-loan','owner').wasm);
  const grant=read(dir,'grant'),shell=read(dir,'candidate');
  assert.deepEqual(grant,read('prism/cover','grant'));
  assert.equal(original.key,shell.key);
  assert.notEqual(original.address,shell.address);
  if(publish){
    for(const name of [...launches,...sessions,'protocol','worker','equivalence','decision'])
      assert(!existsSync(join(dir,name+'.json')),name);
    const numeric=join(dir,'../numeric/results');
    const actual=realize(numeric,true);
    assert.equal(actual.owner.wasm,owner.wasm);
    assert.deepEqual(actual.witness.sites,realize('prism/column-loan').witness.sites);
    assert.equal(compareBinary(dir,'control',prior.wasmSha256,'published'),original.address);
    assert.equal(compareBinary(dir,'candidate',owner.wasm,'target'),shell.address);
  }
  return seal(dir,'protocol',graph([
    ['admission',[],{permission,grant,inputs:sources(inputs)}],
    ['composition',['admission'],{owner,positions,original,shell}],
    ['integrity',['composition'],integrity(dir,owner)],
    ['observation',['integrity'],{tasks,phases,clocks,orders}]
  ]),publish);
}

export async function verify(dir,mode='check',platform){
  assert(['check','commit','observe','replay','issue'].includes(mode));
  const agreement=await protocol(dir,mode==='commit',platform);
  if(mode==='commit')return agreement;
  const {rows,decision:worker}=compare(dir);
  if(mode==='observe')for(const k of sessions)assert(!existsSync(join(dir,k+'.json')));
  const observation=await seal(dir,'worker',graph([
    ['protocol',[],agreement],['execution',['protocol'],rows],
    ['price',['execution'],worker]
  ]),mode==='observe');
  if(['observe','replay'].includes(mode))return observation;
  const first=block(dir,'first'),reverse=block(dir,'reverse');
  assert.deepEqual(first.map(r=>r.arm),orders.first);
  assert.deepEqual(reverse.map(r=>r.arm),orders.reverse);
  const application=price(first,reverse);
  const eligible=worker.gate.eligible&&application.gate.eligible;
  const selected=eligible?read(dir,'candidate').address:original.address;
  const decision={worker,application,eligible,selected};
  const receipt=await seal(dir,'equivalence',graph([
    ['worker',[],observation],['first',['worker'],first],['reverse',['worker'],reverse],
    ['selection',['first','reverse'],decision]
  ]),mode==='issue');
  if(mode==='issue')writeRecord(join(dir,'decision.json'),decision);
  assert.deepEqual(read(dir,'decision'),decision);
  return receipt;
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
