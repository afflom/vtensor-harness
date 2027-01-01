// Wllama terminates the worker directly. In the separate lifecycle probe,
// carry the provider counters with the existing completion acknowledgments.
// No clock from this instrumented run enters the promotion decision.
import {registerHooks} from 'node:module';
import {names} from './lower.mjs';
import assert from 'node:assert/strict';
const probe=new URL('../probe-browser.mjs?lifecycle',import.meta.url);
const driver=new URL('../continuous/measure.mjs',import.meta.url);
function patchRuntime(bytes){
  const text=bytes.toString();
  const marker='const msg = (data, transfer) => postMessage(data, transfer);';
  const hook='  onRecvMsg(e) {';
  for(const key of [marker,hook])assert.equal(text.split(key).length,2,key);
  const msg=`const msg = (data, transfer) => {
    if (data.callbackId!=null && typeof Module?._prism_dispatch_observation==='function')
      data.dispatch=Object.fromEntries(${JSON.stringify(names)}.map((name,i)=>[name,Module._prism_dispatch_observation(i)]));
    postMessage(data,transfer);
  };`;
  return text.replace(marker,()=>JSON.stringify(msg).slice(1,-1)).replace(hook,
    hook+' if(e.data?.dispatch)globalThis.prismDispatch=e.data.dispatch;');
}
globalThis.patchDispatchProbe=patchRuntime;
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==probe.href&&url!==driver.href)return r;
  let source=Buffer.from(r.source).toString();
  function edit(key,value){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  }
  if(url===probe.href){
    edit('? readFileSync(join(build, path))',"? path==='esm/index.js'?globalThis.patchDispatchProbe(readFileSync(join(build,path))):readFileSync(join(build,path))");
    edit('return { result, receipt, elapsedMs };','result.dispatch=globalThis.prismDispatch;return { result, receipt, elapsedMs };');
  }else{
    edit('runs[name]={scores,','runs[name]={scores,dispatch:result.dispatch,');
  }
  return {...r,source};
}});
await import('../prices/suite.mjs');
