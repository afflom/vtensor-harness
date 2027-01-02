import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {validate} from '../port-overlap/confirm.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {inspect} from '../package-source/verify.mjs';
import {stalls} from '../residual/pressure.mjs';
import {quote} from '../column-domain/settle.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {headers} from '../../prism/obligations/headers.mjs';
import authority from '../../prism/visit-price/equivalence.json' with {type:'json'};
import control from '../../prism/shell/compiled.json' with {type:'json'};

export const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export const sources=files=>files.map(f=>[f,identity(readFileSync(f,'utf8'))]);
export const graph=steps=>({action:'create',initialCredits:authority.checkpoint.credits,
  steps:steps.map(([id,requires,value])=>({id,requires,payloadKappa:identity(value)}))});
const files=['prism/obligations/headers.mjs','src/prism/header-domain.mjs','src/prism/checkpoint-stages.mjs',
  'tools/package-source/chat.mjs','tools/column-domain/settle.mjs','tools/column-domain/resolve.mjs',
  'tools/residual/pressure.mjs','tools/shell/compile.mjs','tools/image/check.mjs','tools/image/pack.mjs',
  ...['lower.mjs','trial.mjs','control.mjs','oracle.mjs','site.sh','run.sh','verify.mjs'].map(f=>'tools/headers/'+f)];
const order=['control','candidate','candidate','control'];
const reverse=order.map(a=>a==='control'?'candidate':'control');
const clocks={
  activationMs:r=>r.chat.activationMs,
  throughSignature:r=>r.chat.activationMs+r.chat.signatureMs,
  throughAnswer:r=>r.chat.activationMs+r.chat.completionMs,
  wallMs:r=>r.wallMs
};
export function rows(dir,block){
  const candidate=read(dir,'candidate');
  assert.notEqual(candidate.address,control.address);
  assert.equal(candidate.key,control.key);
  return (block==='first'?order:reverse).map((arm,i)=>{
    const r=read(dir,block+'-'+i);
    assert.equal(r.arm,arm);
    const app=arm==='control'?control:candidate;
    assert.equal(r.address,app.address);
    inspect(r.chat);
    assert.equal(r.chat.appCacheEntries,app.files);
    assert(Number.isFinite(r.chat.rowMs)&&r.chat.rowMs>0&&r.chat.rowMs<=r.chat.completionMs);
    stalls(r);
    return r;
  });
}
export function assess(trials){
  const price=quote(trials.map(({arm,wallMs,chat:c})=>({candidate:arm==='candidate',wallMs,
    readyMs:c.appMs+c.activationMs,elapsedMs:c.completionMs})));
  const mean=(arm,f)=>trials.filter(r=>r.arm===arm).reduce((a,r)=>a+f(r),0)/(trials.length/2);
  const observations=Object.entries(clocks).map(([clock,f])=>({workload:'offline image',clock,
    control:mean('control',f),candidate:mean('candidate',f),pairs:trials.length/2}));
  return {price,observations};
}
export function decide(first,second){
  assert.deepEqual(first.map(r=>r.arm),order);
  assert.deepEqual(second.map(r=>r.arm),reverse);
  const both=[...first,...second],combined=assess(both),independent=assess(second);
  const checks={independent:independent.observations,combined:combined.observations};
  for(let i=0;i<both.length;i+=2){
    assert.notEqual(both[i].arm,both[i+1].arm);
    checks['without-'+i/2]=assess(both.filter((_,j)=>j<i||j>=i+2)).observations;
  }
  return {combined,independent,checks,gate:compileGate(checks)(checks)};
}
export async function verify(dir,action='check'){
  const trials=rows(dir,'first');
  const binding=read(dir,'binding');
  assert.deepEqual(binding.binding,headers().binding);
  const plan=validate(graph([
    ['original',[],{trials,binding,control,candidate:read(dir,'candidate'),price:assess(trials),
      recovery:read(dir,'recovery'),oracle:read(dir,'headers')}],
    ['reverse',['original'],{sources:sources(files),reverse}],
    ['confirmation',['reverse'],{clocks:Object.keys(clocks),checks:['independent','combined','omit each adjacent pair']}]
  ]));
  if(action==='commit'){
    assert(!existsSync(join(dir,'protocol.json'))&&!existsSync(join(dir,'reverse-0.json')));
    writeRecord(join(dir,'protocol.json'),await issue(plan));
  }
  return check(plan,read(dir,'protocol'));
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
