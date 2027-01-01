import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {verify as predecessor} from '../attest/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {deployed} from '../equations/verify.mjs';
import {lower} from './site.mjs';
import parent from '../../prism/components/browser.json' with {type:'json'};
import authority from '../../prism/attest/equivalence.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));

export function validate(observations){
  assert.equal(observations.length,2);
  const [before,after]=observations;
  for(const row of observations){
    assert.equal(row.provider,parent.activation.providerKappa);
    assert.match(row.order,/^blake3:[0-9a-f]{64}$/);
    for(const [key,value] of Object.entries(row)){
      if(!['provider','order'].includes(key))assert(Number.isSafeInteger(value)&&value>=0,key);
    }
    assert(row.frames>0&&row.delivered>0&&row.transportPeakBytes>0);
    assert(row.forwardedBytes<=row.delivered&&row.reusedAddressBytes<=row.delivered);
  }
  for(const key of ['order','frames','delivered','largest'])assert.equal(after[key],before[key],key);
  for(const key of ['sourceBytes','forwardedBytes','reusedAddressBytes'])assert.equal(after[key],after.delivered,key);
  assert.equal(after.ringRuns,after.frames);
  assert.equal(after.exactFrames,after.frames);
  assert.equal(after.transportPeakBytes,after.largest);
  for(const key of ['sourceBytes','ringRuns','transportPeakBytes'])assert(after[key]<before[key],key);
}

export async function plan(dir,live=false){
  const observations=read(dir,'observations'),browser=read(dir,'lifecycle'),site=read(dir,'site');
  validate(observations);
  const {compiled,...binding}=await lower();
  assert.equal(identity(compiled['weight-reader']),binding.modules['weight-reader']);
  assert.deepEqual(browser.binding,binding);
  for(const key of ['worker','weights','headers','wasmSha256'])assert.deepEqual(browser[key],parent[key]);
  assert.equal(browser.activation.providerKappa,parent.activation.providerKappa);
  for(const [name,control] of Object.entries(parent.runs)){
    for(const key of ['scores','usage','viewDerivations'])
      assert.deepEqual(browser.runs[name][key],control[key],name+' '+key);
  }
  if(live){
    assert.deepEqual(site,current());
    verifyBrowser(browser,deployed());
    const modules=Object.keys(site).filter(f=>f.endsWith('.js')).map(f=>readFileSync(f,'utf8'));
    assert.equal(modules.filter(s=>s.includes('Invalid fixed operand ownership')&&s.includes('viewDerivations')).length,1);
  }else verifyOutcomes(browser);
  const steps=[];
  function add(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const prior=add('worker',[await predecessor('prism/attest'),parent.worker,parent.wasmSha256]);
  const range=add('extent',[parent.binding,...['src/prism/paging.mjs','src/host/kappa-store.mjs',
    'src/host/weight-reader.mjs','src/prism/transport.mjs'].map(source)],prior);
  const own=add('ownership',[binding,source('tools/placement/site.mjs'),source('test/placement-cell.test.mjs')],range);
  const trace=add('trace',source('tools/placement/trace.mjs'),range);
  const before=add('control',observations[0],trace);
  const after=add('transfer',observations[1],trace,own);
  const costs=add('costs',source('tools/placement/compare.mjs'),before,after);
  const inference=add('inference',[source('tools/placement/suite.mjs'),browser],own);
  add('delivery',[site,source('tools/placement/verify.mjs'),source('tools/placement/reproduce.sh')],inference,costs);
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='plan'||action==='issue'){
    writeRecord(join(dir,'site.json'),current());
    const graph=await plan(dir,true);
    if(action==='plan')console.log(JSON.stringify(graph));
    else writeRecord(join(dir,'equivalence.json'),await issue(graph));
  }else console.log(await verify(dir,true));
}
