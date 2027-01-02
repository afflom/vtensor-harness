import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {lower} from './lower.mjs';
import {lower as released} from '../settle/site.mjs';
import {assembly} from '../../prism/obligations/assembly.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {validate} from '../port-overlap/confirm.mjs';
import {quote} from '../column-domain/settle.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {replay} from '../volume/verify.mjs';
import parent from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import stream from '../../prism/volume/stream.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};
import fixed from '../../prism/extent-team/catalog.json' with {type:'json'};
import {validate as partition} from '../extent-team/catalog.mjs';
import directory from '../../prism/loader/catalog.json' with {type:'json'};
import authority from '../../prism/visit-price/equivalence.json' with {type:'json'};
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const files=['test/browser-assembly.test.mjs','tools/assembly/report.mjs','src/prism/assembly.mjs','src/prism/volume.mjs','tools/assembly/qualify.sh','prism/obligations/assembly.mjs','tools/cover/trial.mjs',
  'tools/probe-browser.mjs','tools/column-domain/settle.mjs','tools/column-domain/resolve.mjs',
  ...['lower.mjs','trial.mjs','run.sh','verify.mjs'].map(k=>'tools/assembly/'+k)];
const sources=()=>files.map(path=>[path,identity(readFileSync(path,'utf8'))]);
const graph=steps=>({action:'create',initialCredits:authority.checkpoint.credits,
  steps:steps.map(([id,requires,value])=>({id,requires,payloadKappa:identity(value)}))});
const jobs=partition(fixed);
const admitted=jobs.reduce((n,x)=>n+x.bytes,0);
const order=['control','candidate','candidate','control'];
const reverse=order.map(arm=>arm==='control'?'candidate':'control');
const clocks=['longest','readyMs','throughFirst','throughAnswer','wallMs'];
export async function build(){
  const {compiled}=await released();
  return lower(compiled);
}
export function audit(r,binding){
  assert(['control','candidate'].includes(r.arm)&&r.volume===true);
  assert.equal(r.binding,identity(r.arm==='candidate'?binding:parent.binding));
  assert.equal(r.preflight,admitted);
  assert.equal(r.joint,0);
  assert.equal(r.loaderBytes,directory.delivered);
  assert.equal(r.unconfirmed,0);
  assert.equal(r.task,'stream');
  assert.deepEqual(r.usage,stream.usage);
  assert.equal(r.text,stream.text);
  for(const key of ['mountMs','loadMs','verifyMs','firstMs','readyMs','elapsedMs','wallMs','longest'])
    assert(Number.isFinite(r[key])&&r[key]>0,key);
  assert(r.longest<=r.mountMs+r.verifyMs&&r.mountMs+r.verifyMs+r.loadMs<=r.readyMs);
  assert(r.firstMs<=r.elapsedMs&&r.elapsedMs+r.readyMs<=r.wallMs);
  assert(Number.isSafeInteger(r.frames)&&r.frames>=0);
  for(const key of ['workers','verificationBytes','runtimePeakBytes','transportPeakBytes','sourceBytes','leafReads'])
    assert(Number.isSafeInteger(r[key])&&r[key]>0,key);
  assert(r.runtimePeakBytes>=r.verificationBytes);
  const c=r.counters;
  for(const key of ['routeMacs','routeCoefficients','transportColumns','proofJobs','operandEarlyBytes','transportWaitMicros',
    'poolCapacityBytes','poolPeakBytes','transportLeadMicros','hashMicros','waitMicros','operandPlaceMicros'])
    assert(Number.isSafeInteger(c[key])&&c[key]>=0,key);
  assert(c.poolPeakBytes<=c.poolCapacityBytes&&c.routeMacs>0&&c.transportColumns>0);
  for(const p of [r.before,r.after])assert(p.load.length&&p.load.every(n=>n>=0&&Number.isFinite(n))&&
    Number.isSafeInteger(p.freeBytes)&&p.freeBytes>=0);
  return {...r,candidate:r.arm==='candidate',throughFirst:r.readyMs+r.firstMs,throughAnswer:r.readyMs+r.elapsedMs};
}
export function assess(rows,binding){
  const samples=rows.map(r=>audit(r,binding));
  assert.equal(new Set(rows.map(r=>identity(r))).size,rows.length);
  const [first]=samples;
  for(const row of samples){
    for(const key of ['workers','verificationBytes','transportPeakBytes'])assert.equal(row[key],first[key]);
    for(const key of ['routeMacs','routeCoefficients','transportColumns'])assert.equal(row.counters[key],first.counters[key]);
  }
  const mean=(arm,key)=>samples.filter(r=>r.arm===arm).reduce((s,r)=>s+(r[key]??r.counters[key]),0)/(samples.length/2);
  const observations=clocks.map(clock=>({workload:'image',clock,pairs:samples.length/2,
    control:mean('control',clock),candidate:mean('candidate',clock)}));
  const price=quote(samples);
  assert.equal(price.less,mean('candidate','wallMs')<mean('control','wallMs'));
  const metrics=['frames',...clocks,'mountMs','verifyMs','loadMs','firstMs','elapsedMs','sourceBytes',
    'transportWaitMicros','poolPeakBytes','runtimePeakBytes','transportPeakBytes','routeMacs','transportColumns'];
  const account=Object.fromEntries(['control','candidate'].map(arm=>
    [arm,Object.fromEntries(metrics.map(k=>[k,mean(arm,k)]))]));
  return {observations,price,account};
}
function rows(dir,stage){
  return (stage==='first'?order:reverse).map((arm,i)=>{
    const row=read(dir,stage+'-'+i);
    assert.equal(row.arm,arm);
    return row;
  });
}
function protocol(dir,binding){
  const trials=rows(dir,'first');
  // Replay the exact sources committed before the order reversal. A
  // later diagnostic correction can add a reversible delta. Every live
  // source and the history itself are sealed again at settlement.
  const {original,edits}=read(dir,'sources');
  assert.deepEqual(original.map(([name])=>name),files);
  for(const [path,hash] of original){
    const text=readFileSync(path,'utf8');
    let restored='',cursor=0;
    for(const [start,end,prior] of edits[path]??[]){
      assert(Number.isSafeInteger(start)&&Number.isSafeInteger(end));
      assert(cursor<=start&&start<=end&&end<=text.length&&typeof prior==='string');
      restored+=text.slice(cursor,start)+prior;
      cursor=end;
    }
    assert.equal(identity(restored+text.slice(cursor)),hash);
  }
  return validate(graph([
    ['original',[],{trials,binding,price:assess(trials,binding)}],
    ['reverse',['original'],{sources:original,reverse}],
    ['confirmation',['reverse'],{clocks,checks:['independent','combined','omit each adjacent pair']}]
  ]));
}
export function decide(first,second,binding){
  assert.deepEqual(first.map(r=>r.arm),order);
  assert.deepEqual(second.map(r=>r.arm),reverse);
  const both=first.concat(second);
  const combined=assess(both,binding);
  const independent=assess(second,binding);
  const checks={independent:independent.observations,combined:combined.observations};
  for(let n=0;n<both.length;n+=2){
    assert.notEqual(both[n].arm,both[n+1].arm);
    checks['without-'+n/2]=assess(both.filter((_,i)=>i<n||i>=n+2),binding).observations;
  }
  return {checks,combined,independent,gate:compileGate(checks)(checks)};
}
function qualify(dir,binding,seal){
  const first=rows(dir,'first'),second=rows(dir,'reverse');
  const decision=decide(first,second,binding);
  const lifecycle=read(dir,'lifecycle');
  assert.deepEqual(Object.keys(lifecycle).sort(),Object.keys(parent.runs).sort());
  for(const [name,row] of Object.entries(lifecycle)){
    for(const field of ['usage','scores'])assert.deepEqual(row[field],parent.runs[name][field]);
    assert(Number.isSafeInteger(row.sourceBytes)&&row.sourceBytes>=0);
    if(!parent.runs[name].sourceBytes)assert.equal(row.sourceBytes,0);
  }
  const prefill=read(dir,'prefill');
  assert.equal(prefill.arm,'candidate');
  assert.equal(prefill.binding,identity(binding));
  assert.equal(prefill.preflight,admitted);
  assert.equal(prefill.loaderBytes,directory.delivered);
  assert.equal(prefill.task,'prefill');
  assert.equal(prefill.volume,true);
  assert.equal(prefill.unconfirmed,0);
  for(const k of ['usage','scores'])assert.deepEqual(prefill[k],parent.runs.prefill[k]);
  for(const k of ['routeMacs','transportColumns'])assert.equal(prefill.counters[k],parent.runs.prefill.pins[k]);
  const gap=read(dir,'gap'),damage=read(dir,'damage');
  assert.deepEqual(gap,{task:'gap',reason:'Fixed extent identity mismatch'});
  assert.equal(damage.task,'damage');
  assert.match(damage.reason,/Weight frame address mismatch/);
  assert(damage.bytes>0);
  const plan=graph([
    ['source',[],{parent:replay('prism/volume'),pin,sources:sources(),history:read(dir,'sources')}],
    ['selection',['source'],{key:assembly().key,program:binding}],
    ['fixed',['selection'],{jobs,admitted,gap}],
    ['placement',['selection'],{support:pin.runs,cut:assembly().cut}],
    ['publication',['fixed','placement'],{damage,worker:parent.worker,wasm:parent.wasmSha256}],
    ['numerical',['publication'],{prefill,lifecycle}],
    ['protocol',['publication'],seal],
    ['streams',['protocol','numerical'],{first,second}],
    ['decision',['streams'],decision]
  ]);
  return {plan,decision};
}
export async function verify(dir,action){
  const {binding}=await build();
  if(action==='commit')writeRecord(join(dir,'sources.json'),{original:sources(),edits:{}});
  const record=protocol(dir,binding);
  if(action==='commit')writeRecord(join(dir,'protocol.json'),await issue(record));
  const seal=check(record,read(dir,'protocol'));
  if(['commit','check'].includes(action))return seal;
  const {plan,decision}=qualify(dir,binding,seal);
  if(action==='issue'){
    writeRecord(join(dir,'equivalence.json'),await issue(plan));
    writeRecord(join(dir,'decision.json'),decision);
  }
  assert.deepEqual(read(dir,'decision'),decision);
  return check(plan,read(dir,'equivalence'));
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
