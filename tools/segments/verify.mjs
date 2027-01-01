import {predecessor} from '../pins/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as history} from '../boundaries/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {deployed} from '../equations/verify.mjs';
import {dictionary} from '../../native/continuous/model.mjs';
import {lower} from './site.mjs';
import {telemetry,fields} from './telemetry.mjs';
import {partition} from './catalog.mjs';
import parent from '../../prism/boundaries/lifecycle.json' with {type:'json'};
import authority from '../../prism/boundaries/equivalence.json' with {type:'json'};
import verifier from '../../prism/verifier.json' with {type:'json'};
import catalog from '../../prism/segments/catalog.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const sum=ranges=>ranges.reduce((n,[a,b])=>n+b-a,0);
const rows=catalog.shards.flatMap(s=>s.segments);
export function validate(pairs,browser){
  assert.equal(catalog.shards.length,dictionary.fixed.length);
  let index=0,verified=0;
  for(const [i,{ranges,segments,leaves}] of catalog.shards.entries()){
    const operands=segments.map(s=>({...s,shape:[s.units]}));
    assert.deepEqual(partition(dictionary.fixed[i],operands,verifier.width),{fixed:ranges,segments});
    const groups=segments.reduce((n,s)=>n+Math.ceil(s.bytes/s.block),0);
    if(groups){
      const bytes=Buffer.from(leaves,'base64');
      assert.equal(bytes.length,groups*dictionary.width);
      assert.equal(bytes.toString('base64'),leaves);
      index+=leaves.length*Uint16Array.BYTES_PER_ELEMENT;
    }else assert.equal(leaves,undefined);
    verified+=sum(ranges);
  }
  const original=dictionary.fixed.reduce((n,r)=>n+sum(r),0);
  assert.equal(original-verified,rows.reduce((n,s)=>n+s.bytes,0));
  const next=identity(browser.binding.modules),prior=identity(parent.binding.modules);
  assert.notEqual(next,prior);
  assert.deepEqual(pairs.map(p=>p.binding),[next,prior,prior,next]);
  for(const p of pairs){
    assert.deepEqual(p.scores,parent.runs.prefill.scores);
    assert.deepEqual(p.usage,parent.runs.prefill.usage);
    assert.equal(p.workers,pairs[0].workers);
    assert.equal(p.loaderBytes,pairs[0].loaderBytes);
    for(const t of [p.verifyMs,p.readyMs,p.elapsedMs,p.wallMs])assert(Number.isFinite(t)&&t>0);
    assert(p.verifyMs<=p.readyMs&&p.readyMs+p.elapsedMs<=p.wallMs);
    const candidate=p.binding===next;
    assert.equal(p.verifiedBytes,candidate?verified:original);
    assert.equal(p.verificationBytes,pairs[1].verificationBytes+(candidate?index:0));
    if(candidate){
      for(const key of Object.values(fields))assert(Number.isSafeInteger(p[key])&&p[key]>=0);
      assert(p.rowProofGroups>p.rowProofHits&&p.rowProofBytes>0);
      assert(p.rowProofReads>=p.rowProofBytes);
      assert(p.verifiedBytes+p.rowProofReads<original);
    }
  }
}
export async function plan(dir,live=false){
  const observations=read(dir,'pairs'),browser=read(dir,'lifecycle'),site=read(dir,'site');
  const refusal=read(dir,'refusal');
  assert.equal(refusal.binding,'Missing verified row binding');
  assert.deepEqual(refusal.result.map(r=>r.name),rows.map(r=>r.name));
  for(const [i,result] of refusal.result.entries()){
    const {block,bytes}=rows[i];
    assert.equal(result.rejected,'Indexed row identity mismatch');
    assert.equal(result.closed,'Weight reader closed after failed transfer');
    assert.equal(result.untyped,'Untyped indexed read');
    const groups=new Set([0,1,Math.floor((bytes-1)/block)]);
    assert.equal(result.rowProofHits,1);
    assert.equal(result.rowProofGroups,groups.size+1);
    assert.equal(result.rowProofBytes,[...groups].reduce((n,g)=>n+Math.min(block,bytes-g*block),0));
  }
  const {compiled,...binding}=await lower();
  for(const [name,text] of Object.entries(compiled))assert.equal(identity(text),binding.modules[name]);
  assert.deepEqual(browser.binding,binding);
  validate(observations,browser);
  for(const key of ['worker','weights','headers','wasmSha256'])assert.deepEqual(browser[key],parent[key]);
  assert.equal(browser.activation.providerKappa,parent.activation.providerKappa);
  for(const [name,control] of Object.entries(parent.runs))
    for(const key of ['scores','usage','viewDerivations'])
      assert.deepEqual(browser.runs[name][key],control[key],name+' '+key);
  if(live){
    assert.deepEqual(site,current());
    verifyBrowser(browser,deployed());
    const modules=Object.keys(site).filter(f=>f.endsWith('.js')).map(f=>readFileSync(f,'utf8'));
    for(const term of ['Invalid fixed operand ownership','Untyped indexed read','Indexed row identity mismatch',
      'Missing verified row binding','viewDerivations',...Object.keys(fields)])
      assert(modules.some(s=>s.includes(term)),term);
    assert(modules.some(s=>s.includes(catalog.key)));
  }else verifyOutcomes(browser);
  const steps=[];
  function add(id,value,paths,...requires){
    const inputs=paths.map(path=>[path,predecessor(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const prior=add('history',await history('prism/boundaries'),['tools/segments/history.mjs',
    'prism/segments/predecessor.json','tools/boundaries/verify.mjs','test/boundaries.test.mjs']);
  const index=add('partition',catalog.key,['tools/segments/catalog.mjs','tools/segments/views.mjs'],prior);
  const reader=add('binding',binding,['tools/segments/site.mjs','test/segments.test.mjs'],index);
  const integrity=add('integrity',refusal,['tools/segments/refusal.mjs'],reader);
  const measures=add('observations',observations,['tools/segments/trial.mjs'],reader);
  const inference=add('numerical',browser,['tools/segments/suite.mjs'],reader);
  const trace=add('telemetry',await telemetry(),['tools/segments/telemetry.mjs'],reader);
  add('delivery',site,['tools/segments/verify.mjs','tools/segments/seal.mjs','test/pages.test.mjs',
    'tools/segments/reproduce.sh'],inference,integrity,measures,trace);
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
