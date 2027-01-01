// Wllama terminates the worker directly. In the separate lifecycle probe,
// carry the provider counters with the existing completion acknowledgments.
// No clock from this instrumented run enters the promotion decision.
import {registerHooks} from 'node:module';
import {lower} from './lower.mjs';
import assert from 'node:assert/strict';
const probe=new URL('../probe-browser.mjs?lifecycle',import.meta.url);
const driver=new URL('../continuous/measure.mjs',import.meta.url);
const {proof:{names}}=lower();
function patchRuntime(bytes){
  const text=bytes.toString();
  const marker='const msg = (data, transfer) => postMessage(data, transfer);';
  const hook='  onRecvMsg(e) {';
  for(const key of [marker,hook])assert.equal(text.split(key).length,2,key);
  const msg=`const msg = (data, transfer) => {
    if (data.callbackId!=null && typeof Module?._prism_quote_observation==='function')
      data.pricing=Object.fromEntries(${JSON.stringify(names)}.map((name,i)=>[name,Module._prism_quote_observation(i)]));
    postMessage(data,transfer);
  };`;
  return text.replace(marker,()=>JSON.stringify(msg).slice(1,-1)).replace(hook,
    hook+' if(e.data?.pricing)globalThis.prismPricing=e.data.pricing;');
}
globalThis.patchPricingProbe=patchRuntime;
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==probe.href&&url!==driver.href)return r;
  let source=Buffer.from(r.source).toString();
  function edit(key,value){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  }
  if(url===probe.href){
    edit('? readFileSync(join(build, path))',"? path==='esm/index.js'?globalThis.patchPricingProbe(readFileSync(join(build,path))):readFileSync(join(build,path))");
    edit('return { result, receipt, elapsedMs };','result.pricing=globalThis.prismPricing;return { result, receipt, elapsedMs };');
  }else{
    edit('runs[name]={scores,','runs[name]={scores,pricing:result.pricing,');
  }
  return {...r,source};
}});
await import('../prices/suite.mjs');
