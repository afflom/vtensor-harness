// Interrupt after the first actual worker ownership handoff. A waiting
// consumer withdraws too. The surviving request must execute independently.
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {worker} from '../demand/outcomes.mjs';
import {deployed} from '../equations/verify.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {verifyPins} from './sample.mjs';
import {fields} from './telemetry.mjs';
import reference from '../../prism/verification.json' with {type:'json'};
async function withdraw({w,reader,plan,vector,trial}){
  const active=new AbortController(),waiting=new AbortController();
  const lease=await reader.grant(trial,plan.context,{signal:active.signal});
  const other=reader.grant(vector,plan.context,{signal:waiting.signal})
    .then(()=>{throw Error('Withdrawn request ran');},e=>e.name);
  const survivor=reader.grant(vector,plan.context);
  const confirm=reader.send.confirm;
  reader.send.confirm=value=>{
    confirm(value);
    if(!active.signal.aborted){waiting.abort();active.abort();}
  };
  let aborted=false;
  try{
    await w.createCompletion({...trial,abortSignal:active.signal});
  }catch(error){
    if(error.name!=='AbortError')throw error;
    aborted=true;
  }finally{reader.send.confirm=confirm;}
  if(!active.signal.aborted)throw Error('No operand handoff');
  const closed=lease.finish('cancelled');
  const next=await survivor;
  const result=await w.createCompletion({...vector,cache_prompt:next.cachePrompt});
  next.chunk(result);
  const final=next.finish('ok');
  return {aborted,queued:await other,closed,final,result};
}
const url=new URL('../probe-browser.mjs?cancel',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  const s=Buffer.from(r.source).toString(),marker='if (fresh) {';
  assert.equal(s.split(marker).length,2);
  return {...r,source:s.replace(marker,()=> 'return await ('+withdraw+')({w,reader,plan,vector,trial});'+marker)};
}});
const {probeBrowser}=await import(url).finally(()=>hook.deregister());
const [dir,out]=process.argv.slice(2),build=resolve(dir);
const shape=worker(build);
assert.deepEqual(shape,JSON.parse(readFileSync(build+'/pins.json')).proof);
const {output,unused}=await probeBrowser({build,artifact:deployed(),vector:reference.vector,trial:reference.control.vector});
assert.deepEqual(unused,[]);
const {aborted,queued,closed,final,result}=output;
assert.equal(aborted,true);
assert.equal(queued,'AbortError');
assert.equal(closed.outcome,'cancelled');
assert.equal(final.outcome,'ok');
assert.equal(final.usage.cached,0);
const pack=({costs})=>{
  assert.equal(costs.unconfirmed,0);
  const row=Object.fromEntries(Object.values(fields).map(k=>[k,costs[k]]));
  verifyPins(row);
  assert(row.operandPins>0);
  return row;
};
const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
assert.deepEqual(scores,reference.native);
const receipt={worker:shape,aborted,queued,outcome:closed.outcome,withdrawn:pack(closed),survivor:pack(final),usage:final.usage,scores};
writeRecord(out,receipt);
console.log(receipt);
