import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {graph,sources,read,rows,assess,decide} from '../headers/verify.mjs';
import {validate} from '../port-overlap/confirm.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {lower as released} from '../settle/site.mjs';
import {lower} from './lower.mjs';
import control from '../../prism/shell/compiled.json' with {type:'json'};

const files=['prism/obligations/occupancy.mjs','prism/obligations/support.mjs',
  'tools/cover/trial.mjs','tools/probe-browser.mjs','tools/package-source/chat.mjs',
  'tools/package-source/verify.mjs','tools/column-domain/settle.mjs','tools/column-domain/resolve.mjs',
  'tools/residual/pressure.mjs','tools/shell/compile.mjs','tools/ready/lower.mjs',
  ...['trial.mjs','site.sh','control.mjs','verify.mjs'].map(f=>'tools/headers/'+f),
  ...['lower.mjs','probe.mjs','run.sh','measure.py','verify.mjs'].map(f=>'tools/occupancy/'+f)];
const costs=['utime','stime','maxrss','minflt','majflt','nvcsw','nivcsw','inblock','oublock'];
export function block(dir,name){
  return rows(dir,name).map((r,i)=>{
    const usage=read(dir,name+'-'+i+'.usage');
    assert.deepEqual(Object.keys(usage),costs);
    for(const key of costs)assert(Number.isFinite(usage[key])&&usage[key]>=0);
    assert(usage.maxrss>0&&usage.utime>0);
    return {...r,usage};
  });
}
const clocks={
  signatureMs:c=>c.signatureMs,completionMs:c=>c.completionMs,
  afterSignatureMs:c=>c.completionMs-c.signatureMs
};
export function price(first,reverse){
  const {combined,independent,checks}=decide(first,reverse);
  const both=[...first,...reverse];
  const arms=['control','candidate'];
  for(const [key,observations] of Object.entries(checks)){
    const trials=key==='independent'?reverse:key==='combined'?both:
      both.filter((_,i)=>'without-'+Math.floor(i/2)!==key);
    for(const [clock,f] of Object.entries(clocks)){
      const pairs=trials.length/2;
      const means=arms.map(arm=>trials.filter(r=>r.arm===arm).reduce((a,r)=>a+f(r.chat),0)/pairs);
      observations.push({workload:'submitted',clock,control:means[0],candidate:means[1],pairs});
    }
  }
  const gate=compileGate(checks)(checks);
  return {combined,independent,checks,gate,selected:gate.eligible?'candidate':'control'};
}
export async function verify(dir,action='check'){
  const trials=block(dir,'first');
  const binding=read(dir,'binding');
  assert.deepEqual(binding,lower((await released()).compiled['weight-reader']).binding);
  const plan=validate(graph([
    ['original',[],{trials,binding,control,candidate:read(dir,'candidate'),price:assess(trials),
      prefill:['control','candidate'].map(arm=>read(dir,arm+'-prefill'))}],
    ['reverse',['original'],{sources:sources(files),order:trials.map(r=>r.arm==='control'?'candidate':'control')}],
    ['confirmation',['reverse'],{extraClocks:Object.keys(clocks),checks:['independent','combined','omit each adjacent pair']}]
  ]));
  if(action==='commit'){
    assert(!existsSync(join(dir,'protocol.json'))&&!existsSync(join(dir,'reverse-0.json')));
    writeRecord(join(dir,'protocol.json'),await issue(plan));
  }
  return check(plan,read(dir,'protocol'));
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
