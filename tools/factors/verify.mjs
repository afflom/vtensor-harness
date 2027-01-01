import {historicalSource} from '../boundaries/archive.mjs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {verify as predecessor} from '../placement/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {deployed} from '../equations/verify.mjs';
import {bank,relation} from '../../native/factors/lower.mjs';
import {decision} from '../demand/decision.mjs';
import {historical} from './history.mjs';
import parent from '../../prism/placement/lifecycle.json' with {type:'json'};
import authority from '../../prism/placement/equivalence.json' with {type:'json'};
import admission from '../../prism/borrow/emission.json' with {type:'json'};
import prior from '../../prism/subwords/numerical.json' with {type:'json'};
import sizes from '../../prism/resolution/index.json' with {type:'json'};
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));

export function validate(data){
  for(const host of ['linux','browser']){
    const {program:p,cases}=data[host];
    assert.equal(p.prior,prior[host].output);
    assert.equal(p.law,prior[host].reducer);
    assert.deepEqual(p.domain,prior[host].contract);
    assert.equal(p.bank,identity(bank));
    for(const key of ['reducer','body','program'])assert.match(p[key],/^[a-f0-9]{64}$/);
    assert.notEqual(p.program,p.prior);
    assert.deepEqual(cases.map(c=>c.input),sizes.cases.map(c=>[c.width,c.heads,c.columns,c.calls]));
    for(const {ns} of cases){
      assert(ns.length>0);
      for(const pair of ns)assert(pair.length===2&&pair.every(n=>Number.isSafeInteger(n)&&n>0));
    }
  }
  for(const key of ['reducer','body','bank','domain'])
    assert.deepEqual(data.linux.program[key],data.browser.program[key]);
}
export function compare(paired,browser){
  for(const row of paired){
    assert.deepEqual(row.scores,parent.runs.prefill.scores);
    assert.deepEqual(row.usage,parent.runs.prefill.usage);
    assert(row.wallMs>=row.elapsedMs&&Number.isFinite(row.wallMs));
  }
  return decision(paired,{moduleSha256:parent.wasmSha256},{moduleSha256:browser.wasmSha256});
}
export function validateHost(report,{runner}){
  const {execution,runtime}=admission.validation.prismModel.facets.desiredState;
  assert.equal(runner.before,execution.schedule.borrow.changes.runner.after);
  assert.match(runner.after,/^blake3:[0-9a-f]{64}$/);
  assert.notEqual(runner.before,runner.after);
  assert.equal(report.prior,runtime.native.providerSha256);
  assert.match(report.current,/^[0-9a-f]{64}$/);
  assert.notEqual(report.prior,report.current);
  const {threads,cases}=report;
  assert(Number.isSafeInteger(threads)&&threads>0);
  assert(cases.some(c=>c.streams>1&&c.tokens>1));
  assert(cases.some(c=>c.columns===1));
  for(const {samples,...shape} of cases){
    const reference=sizes.cases.find(c=>['width','heads','columns','tokens','streams','calls'].every(k=>c[k]===shape[k]));
    if(reference)assert.equal(shape.scores,reference.scores);
    assert.match(shape.scores,/^blake3:[0-9a-f]{64}$/);
    assert.deepEqual(samples.map(s=>[s.name,s.team]),[['prior',threads],['current',threads],
      ['current',threads],['prior',threads],['current',1]]);
    for(const {ns} of samples)assert(ns.length===shape.calls&&ns.every(n=>Number.isSafeInteger(n)&&n>0));
  }
  assert(cases.some(c=>c.scores===sizes.cases[0].scores));
}
export async function plan(dir,live=false){
  const data=read(dir,'contractions'),browser=read(dir,'lifecycle'),site=read(dir,'site');
  const paired=read(dir,'paired'),adapter=read(dir,'adapter'),lineage=read(dir,'lineage');
  const index=read(dir,'index'),runner=read(dir,'factor-host');
  validateHost(index,runner);
  validate(data);
  const order=compare(paired,browser);
  for(const key of ['worker','binding','weights','headers'])assert.deepEqual(browser[key],parent[key]);
  assert.equal(browser.activation.providerKappa,parent.activation.providerKappa);
  for(const [name,control] of Object.entries(parent.runs)){
    for(const key of ['scores','usage','viewDerivations'])
      assert.deepEqual(browser.runs[name][key],control[key],name+' '+key);
  }
  for(const key of ['cpu','lib','ops']){
    for(const field of ['before','after'])assert.match(adapter[key][field],/^blake3:[a-f0-9]{64}$/);
    assert.notEqual(adapter[key].before,adapter[key].after);
  }
  assert.equal(lineage.filter(b=>b.previous===parent.wasmSha256&&b.current===browser.wasmSha256).length,1);
  if(live){
    assert.deepEqual(lineage,read('prism/factors','lineage'));
    assert.deepEqual(site,current());
    const bytes=deployed();
    verifyBrowser(browser,bytes);
    verifyBrowser(parent,historical(bytes,parent.wasmSha256));
  }else verifyOutcomes(browser);
  const steps=[];
  function add(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const baseline=add('baseline',[await predecessor('prism/placement'),parent.wasmSha256]);
  const law=add('domain',[relation,bank,source('native/factors/lower.mjs')],baseline);
  const checks=add('boundary',['check.rs','check.sh','measure.mjs'].map(p=>source('tools/factors/'+p)),law);
  const bindings=add('layout',['native/factors/bind.mjs','native/factors/lower.sh','tools/factors/prepare.mjs'].map(source),law);
  const native=add('linux',[data.linux,index,runner,source('tools/factors/parent.mjs'),
    source('tools/factors/linux.sh'),source('tools/resolution/check.cpp'),source('tools/resolution/compare.mjs')],checks,bindings);
  const wasm=add('simd',data.browser,checks);
  const image=add('image',[adapter,lineage,source('tools/factors/control.sh'),source('tools/factors/browser.sh'),
    source('tools/factors/history.mjs'),source('tools/stream/verify.mjs')],wasm,bindings);
  const inference=add('inference',[source('tools/placement/suite.mjs'),browser],image);
  const costs=add('costs',[source('tools/factors/trial.mjs'),source('tools/demand/decision.mjs'),paired,order],image);
  add('delivery',[site,historicalSource('tools/factors/verify.mjs'),historicalSource('test/factors.test.mjs'),
    source('tools/factors/reproduce.sh')],inference,costs,native);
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
