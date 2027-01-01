// Stream the public coding fixture with the browser's default chat policy.
// Timing begins after worker activation. Content arrival precedes rendering.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {worker} from '../demand/outcomes.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import request from '../../prism/fresh-request.json' with {type:'json'};

const url=new URL('../probe-browser.mjs?stream',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  const s=Buffer.from(r.source).toString();
  const key='const lease = reader.grant(';
  assert(s.includes(key));
  return {...r,source:s.replaceAll(key,'const lease = await reader.grant(')};
}});
const {probeBrowser}=await import(url).finally(()=>hook.deregister());
const [dir,out]=process.argv.slice(2);
const build=resolve(dir);
const proof=JSON.parse(readFileSync(join(build,'pins.json'))).proof;
assert.deepEqual(worker(build),proof);
const artifact=readFileSync(join(build,'esm/wasm/wllama.wasm'));
const {chat_template_kwargs,...vector}=request;
const {output,unused}=await probeBrowser({build,artifact,vector,sample:()=>{}});
assert.deepEqual(unused,[]);
const {firstMs,totalMs,text,receipt}=output;
assert(firstMs>0&&totalMs>=firstMs&&text.trim());
assert.equal(receipt.usage.cached,0);
assert.equal(receipt.costs.unconfirmed,0);
const {sourceBytes,localBytes,runtimePeakBytes,transportPeakBytes}=receipt.costs;
writeRecord(out,{worker:proof,wasmSha256:createHash('sha256').update(artifact).digest('hex'),
  request:identity(vector),firstMs,totalMs,text,usage:receipt.usage,sourceBytes,localBytes,runtimePeakBytes,transportPeakBytes});
