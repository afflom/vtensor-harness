// This hook is for the untimed diagnostic only. Sample at the existing
// completion acknowledgment before the browser tears the worker down.
import {registerHooks} from 'node:module';
import {names} from './meter.mjs';
import {replace} from '../ready/lower.mjs';
import assert from 'node:assert/strict';

const page=new URL('../probe-browser.mjs?coverage',import.meta.url);
const trial=new URL('../cover/trial.mjs?occupancy',import.meta.url);
globalThis.measureSupport=bytes=>{
  const marker='const msg = (data, transfer) => postMessage(data, transfer);';
  const msg=`const msg = (data, transfer) => {
    if (data.callbackId!=null && typeof Module?._prism_observed==='function')
      data.support=Object.fromEntries(${JSON.stringify(names)}.map((name,i)=>[name,Module._prism_observed(i)]));
    postMessage(data,transfer);
  };`;
  const text=replace(bytes.toString(),marker,JSON.stringify(msg).slice(1,-1));
  const recv='  onRecvMsg(e) {';
  return replace(text,recv,recv+' if(e.data?.support)globalThis.prismSupport=e.data.support;');
};
const seen=new Set();
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==page.href&&url!==trial.href)return r;
  seen.add(url);
  let s=Buffer.from(r.source).toString();
  const edit=(a,b)=>{s=replace(s,a,b);};
  if(url===page.href){
    edit('? readFileSync(join(build, path))',"? path==='esm/index.js'?globalThis.measureSupport(readFileSync(join(build,path))):readFileSync(join(build,path))");
    edit('return { result, receipt, elapsedMs };','return { result, receipt, elapsedMs,support:globalThis.prismSupport };');
    edit('text, timings, receipt, activation, requests };','text, timings, receipt, activation, requests,support:globalThis.prismSupport };');
  }else{
    edit('const row={arm,task,counters,','const row={arm,task,counters,support:(output.prefill??output).support,');
  }
  return {...r,source:s};
}});
await import('../coefficient-grant/probe.mjs').finally(()=>hook.deregister());
assert.equal(seen.size,2);
