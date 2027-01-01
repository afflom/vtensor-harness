import {predecessor} from '../segments/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as residence} from '../residence/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {deployed} from '../equations/verify.mjs';
import {lower} from './site.mjs';
import parent from '../../prism/factors/lifecycle.json' with {type:'json'};
import authority from '../../prism/residence/equivalence.json' with {type:'json'};
import baseline from '../../prism/placement/observations.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function validate(pairs){
  const [first,last]=pairs;
  assert.equal(pairs.length,2);
  assert.deepEqual(first.next,last.next);
  assert.equal(first.requests,last.requests);
  assert.equal(first.reduced,last.reduced);
  for(const {next,prior,identifyMicros,reduced,requests} of pairs){
    assert.deepEqual(prior,baseline.at(-1));
    assert.match(requests,/^blake3:[a-f0-9]{64}$/);
    for(const k of ['provider','frames','exactFrames','largest','ringRuns','transportPeakBytes'])
      assert.equal(next[k],prior[k]);
    assert(Number.isSafeInteger(reduced)&&reduced>0&&reduced<=prior.frames);
    assert(next.delivered>0&&next.delivered<prior.delivered);
    for(const key of ['sourceBytes','forwardedBytes','reusedAddressBytes'])assert.equal(next[key],next.delivered);
    assert.equal(identifyMicros.length,2);
    assert(identifyMicros.every(t=>Number.isSafeInteger(t)&&t>0));
  }
}
export async function plan(dir,live=false){
  const observations=read(dir,'observations'),browser=read(dir,'lifecycle'),site=read(dir,'site');
  validate(observations);
  const {compiled,...binding}=await lower();
  assert.equal(identity(compiled['weight-reader']),binding.modules['weight-reader']);
  assert.deepEqual(browser.binding,binding);
  for(const key of ['worker','weights','headers','wasmSha256'])assert.deepEqual(browser[key],parent[key]);
  assert.equal(browser.activation.providerKappa,parent.activation.providerKappa);
  for(const [name,control] of Object.entries(parent.runs))
    for(const key of ['scores','usage','viewDerivations'])
      assert.deepEqual(browser.runs[name][key],control[key],name+' '+key);
  if(live){
    assert.deepEqual(site,current());
    verifyBrowser(browser,deployed());
    const modules=Object.keys(site).filter(f=>f.endsWith('.js')).map(f=>readFileSync(f,'utf8'));
    assert.equal(modules.filter(s=>['Invalid fixed operand ownership','Untyped expert read',
      'Indexed tensor extent changed','viewDerivations'].every(t=>s.includes(t))).length,1);
  }else verifyOutcomes(browser);
  const steps=[];
  function add(id,value,paths,...requires){
    const inputs=paths.map(path=>[path,predecessor(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const prior=add('history',await residence('prism/residence'),['tools/boundaries/archive.mjs',
    'prism/boundaries/sources.json','tools/factors/verify.mjs','test/factors.test.mjs']);
  const extent=add('boundaries',binding,['tools/boundaries/site.mjs','test/boundaries.test.mjs'],prior);
  const spans=add('transfer',observations,['tools/boundaries/compare.mjs','tools/residence/browser.mjs'],extent);
  const inference=add('numerical',browser,['tools/boundaries/suite.mjs'],extent);
  add('delivery',site,['tools/boundaries/verify.mjs','tools/boundaries/seal.mjs','test/pages.test.mjs',
    'tools/boundaries/reproduce.sh'],inference,spans);
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue'){
    writeRecord(join(dir,'site.json'),current());
    const graph=await plan(dir,true);
    writeRecord(join(dir,'equivalence.json'),await issue(graph));
  }
  console.log(await verify(dir,true));
}
