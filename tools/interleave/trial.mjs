// Fresh workers, counterbalanced order. No request replay. Bind the exact
// ordered logical demand independently of read grouping and pool retention.
import {registerHooks} from 'node:module';
import {resolve,join} from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {loadavg,freemem} from 'node:os';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {dimensions,verifyRun} from './observe.mjs';
import {fields} from '../pins/telemetry.mjs';
import {worker} from '../demand/outcomes.mjs';
import report from '../../prism/verification.json' with {type:'json'};
import parent from '../../prism/pins/lifecycle.json' with {type:'json'};

const url=new URL('../probe-browser.mjs?coordinates',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=Buffer.from(r.source).toString();
  for(const [a,b] of [
    ['const lease = reader.grant(','const lease = await reader.grant('],
    ['if (profile) return { prefill:', 'if (profile) return { readyMs: performance.now() - entered, requests, prefill:'],
    ["const { Wllama } = await import('./runtime.js');","const entered=performance.now();const { Wllama } = await import('./runtime.js');"]
  ]){
    assert(s.includes(a),a);
    s=s.replaceAll(a,b);
  }
  return {...r,source:s};
}});
const {probeBrowser}=await import(url).finally(()=>hook.deregister());
const [build,control]=process.argv.slice(2).map(x=>resolve(x));
const candidate=join(build,'esm/wasm/wllama.wasm');
const sha=data=>createHash('sha256').update(data).digest('hex');
assert.deepEqual(worker(build),parent.worker);
assert.equal(sha(readFileSync(control)),parent.wasmSha256);
assert.notEqual(sha(readFileSync(candidate)),parent.wasmSha256);
const snapshot=()=>({load:loadavg(),free:freemem()});
const {vector,coding:{prompt:tokens}}=report;
for(const file of [candidate,control,control,candidate]){
  const artifact=readFileSync(file);
  const before=snapshot();
  const start=performance.now();
  const {output,unused}=await probeBrowser({build,artifact,vector,tokens,trace:()=>{},recordRoutes:true});
  const wallMs=performance.now()-start;
  const after=snapshot();
  assert.deepEqual(unused,[]);
  const {receipt,elapsedMs,result}=output.prefill;
  assert.equal(receipt.modelKappa,report.modelKappa);
  const {costs,usage}=receipt;
  const pick=keys=>Object.fromEntries(keys.map(k=>[k,costs[k]]));
  const operands=identity(output.requests.flatMap(([stride,keys])=>keys.map(key=>[stride,key])));
  const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
  const run={...pick([...dimensions,'sourceBytes','leafReads','localMicros','hashMicros']),
    otherSourceBytes:costs.sourceBytes-costs.localBytes-costs.rowProofReads,
    pins:pick(Object.values(fields)),scores,usage,operands,elapsedMs};
  verifyRun(run,parent.runs.prefill);
  console.log(JSON.stringify({module:sha(artifact),workers:output.activation.workers,
    before,after,wallMs,readyMs:output.readyMs,...run}));
}
