// Run against the installed local service. Only count reasoning deltas.
// No raw reasoning, process identifiers or user conversations enter the report.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { target } from '../src/native/api.mjs';
import { product } from '../src/prism/qwen.mjs';
import { modelKappa } from '../src/prism/admission.mjs';

const prompt = process.argv[2];
assert.ok(prompt?.trim(), 'Supply a test prompt');
const endpoint = new URL('http://' + target.host + ':' + target.port);
const group = execFileSync('systemctl',['--user','show',product.id+'.service','-p','ControlGroup','--value'],{encoding:'utf8'}).trim();
assert.ok(group.startsWith('/') && group !== '/');
const root = '/sys/fs/cgroup';
const service = join(root,group);
const read = path => readFileSync(path,'utf8').trim();
const integer = path => {
  const n = Number(read(path));
  assert.ok(Number.isSafeInteger(n) && n >= 0);
  return n;
};
const ids = read(join(service,'cgroup.procs'));
assert.ok(ids);
const limits = [];
for (let dir=service; dir!==root; dir=dirname(dir)) {
  const max = read(join(dir,'memory.max'));
  if (max !== 'max') limits.push({dir,bytes:integer(join(dir,'memory.max'))});
}
const counters = () => Object.fromEntries(read(join(service,'memory.events')).split('\n').map(line=>{
  const [key,value] = line.split(' ');
  return [key,Number(value)];
}));
function snapshot() {
  assert.equal(read(join(service,'cgroup.procs')),ids,'Provider process set changed');
  const mem = read('/proc/meminfo');
  const available = Number(/^MemAvailable:\s+(\d+) kB$/m.exec(mem)[1])*1024;
  const headroom = Math.max(0,Math.min(available,...limits.map(({dir,bytes})=>bytes-integer(join(dir,'memory.current')))));
  return {available,headroom,current:integer(join(service,'memory.current')),
    peak:integer(join(service,'memory.peak')),swap:integer(join(service,'memory.swap.current')),events:counters()};
}
const health = async () => {
  const response = await fetch(new URL(target.routes.health,endpoint));
  assert.ok(response.ok);
  const state = await response.json();
  assert.equal(state.modelKappa,modelKappa);
  assert.equal(state.providerState,'Ready');
  assert.ok(!state.busy && state.queued===0,'Service is not idle');
};
await health();
const before = snapshot();
const start = performance.now();
const elapsed = () => Math.round(performance.now()-start);
const response = await fetch(new URL(target.routes.chat,endpoint),{method:'POST',
  headers:{'Content-Type':'application/json'},body:JSON.stringify({model:product.id,stream:true,
    messages:[{role:'user',content:prompt}],chat_template_kwargs:{enable_thinking:true}})});
assert.equal(response.status,200);
let reasoningChunks=0, firstReasoningMs, lastReasoningMs, firstTextMs, timings, finish, done=false, text='';
let minHeadroom=before.headroom, sampledPeak=before.current;
for await(const line of createInterface({input:Readable.fromWeb(response.body)})) {
  if(!line.startsWith('data:')) continue;
  const data=line.slice('data:'.length).trim();
  if(data==='[DONE]'){done=true;continue;}
  const frame=JSON.parse(data);
  const c=frame.choices?.[0];
  if(c?.delta?.reasoning_content?.trim()){
    firstReasoningMs??=elapsed();
    lastReasoningMs=elapsed();
    reasoningChunks++;
  }
  if(c?.delta?.content?.trim()) firstTextMs??=elapsed();
  text+=c?.delta?.content??'';
  if(frame.timings) timings=frame.timings;
  if(c?.finish_reason) finish=c.finish_reason;
  const sample=snapshot();
  minHeadroom=Math.min(minHeadroom,sample.headroom);
  sampledPeak=Math.max(sampledPeak,sample.current);
}
const elapsedMs=elapsed();
const after=snapshot();
console.log(JSON.stringify({modelKappa,before,after,finiteLimits:limits.map(l=>l.bytes),sampledPeak,minHeadroom,
  reasoningChunks,firstReasoningMs,lastReasoningMs,firstTextMs,elapsedMs,
  prefill:timings?.prompt_n,cached:timings?.cache_n,generated:timings?.predicted_n,finish,done,answer:text.trim()},null,2));
assert.ok(done && finish==='stop' && firstTextMs && text.trim());
assert.ok(reasoningChunks>1 && lastReasoningMs>firstReasoningMs,'No sustained reasoning stream');
for(const key of ['oom','oom_kill']) assert.equal(after.events[key],before.events[key]);
await health();
