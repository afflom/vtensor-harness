// Measure the actual startup and first admitted computation. Keep the
// arithmetic WASM and numerical inputs identical across both trial orders.
import {loadavg,freemem} from 'node:os';
import {registerHooks} from 'node:module';
import {resolve,join} from 'node:path';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {worker} from '../demand/outcomes.mjs';
import {deployed} from '../equations/verify.mjs';
import reference from '../../prism/verification.json' with {type:'json'};
import {baseline as release} from './control.mjs';
import {fields} from './telemetry.mjs';
import {lower} from './site.mjs';
// The qualification host can be busy with unrelated tasks. These snapshots
// describe contention and never enter scheduling or trial selection.
const pressure=()=>({load:loadavg(),freeBytes:freemem()});
const url=new URL('../probe-browser.mjs?indexed',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=Buffer.from(r.source).toString();
  function change(key,value){
    assert.equal(s.split(key).length,2,key);
    s=s.replace(key,()=>value);
  }
  change("const { Wllama } = await import('./runtime.js');",`const entered=performance.now();
    const traffic={expertReplies:0,tableBytes:0};
    const post=Worker.prototype.postMessage;
    Worker.prototype.postMessage=function(message){
      if(message?.verb==='fs.read_res'){
        const value=message.args[0];
        if(value.frames||value.table)traffic.expertReplies++;
        if(value.table)traffic.tableBytes+=value.table.byteLength;
      }
      return Reflect.apply(post,this,arguments);
    };
    const { Wllama } = await import('./runtime.js');`);
  change('const snapshot = await verifiedSnapshot({','const verification=performance.now();const snapshot = await verifiedSnapshot({');
  change('const plan = await planPages(snapshot, gguf);','const verified=performance.now();const plan = await planPages(snapshot, gguf);');
  change('if (profile) return { prefill:',`if (profile) return {traffic,routingWidth:plan.routingWidth,readyMs:performance.now()-entered,verifyMs:verified-verification,
    verifiedBytes:snapshot.verifiedBytes,loaderBytes:reader.stats().sourceBytes,prefill:`);
  return {...r,source:s.replaceAll('const lease = reader.grant(','const lease = await reader.grant(')};
}});
const {probeBrowser}=await import(url).finally(()=>hook.deregister());
const [control,candidate]=process.argv.slice(2).map(s=>resolve(s));
const artifact=deployed();
const {vector,coding:{prompt:tokens,native}}=reference;
const binding=JSON.parse(readFileSync(join(candidate,'pins.json')));
const {compiled,...lowered}=await lower();
assert.deepEqual(binding.binding,lowered);
const {modules}=lowered;
// Mirror the full sequence, so both workers appear at each ordinal
// position and each precedes the other equally often in adjacent pairs.
export async function mirror(first){
  const second=first===candidate?control:candidate;
  if(![control,candidate].includes(first))throw Error('Unknown trial build');
  for(const build of [first,second,second,first]){
    assert.deepEqual(worker(build),build===control?release.worker:binding.proof);
    const inputs=build===control?release.binding.modules:modules;
    for(const [name,digest] of Object.entries(inputs))
      assert.equal(identity(readFileSync(join(build,'examples/main/overlay/src/lib/wllama',name+'.mjs'),'utf8')),digest);
    const before=pressure();
    const start=performance.now();
    const {output,unused}=await probeBrowser({build,artifact,vector,tokens,trace(message){
      if(/qtest|[Ee]rror|[Ff]ail/.test(message))console.error(new Date().toISOString(),message.slice(0,180));
    }});
    const wallMs=performance.now()-start;
    const after=pressure();
    assert.deepEqual(unused,[]);
    const {receipt,elapsedMs,result}=output.prefill;
    const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
    assert.deepEqual(scores,native);
    assert.equal(receipt.modelKappa,reference.modelKappa);
    assert.deepEqual(receipt.usage,release.runs.prefill.usage);
    assert.equal(receipt.costs.unconfirmed,0);
    const {sourceBytes,localMicros,hashMicros,leafReads,transportPeakBytes,verificationBytes,
      rowProofBytes,rowProofHits,rowProofGroups,rowProofReads}=receipt.costs;
    const {readyMs,verifyMs,verifiedBytes,loaderBytes}=output;
    const schema=build===control?release.binding.operand.telemetry.fields:fields;
    const pins=Object.fromEntries(Object.values(schema).map(k=>[k,receipt.costs[k]]));
    console.log(JSON.stringify({before,after,routingWidth:output.routingWidth,traffic:output.traffic,pins,worker:worker(build),binding:identity(inputs),workers:output.activation.workers,wallMs,elapsedMs,
      readyMs,verifyMs,verifiedBytes,loaderBytes,usage:receipt.usage,sourceBytes,localMicros,hashMicros,leafReads,
      transportPeakBytes,verificationBytes,rowProofBytes,rowProofHits,rowProofGroups,rowProofReads,scores}));
  }
}
if(import.meta.main){
  await mirror(candidate);
  await mirror(control);
}
