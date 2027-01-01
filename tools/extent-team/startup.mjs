// Isolate the exact changed phase. Each observation starts a new Chromium
// process. Source selection and verification match the full lifecycle probe.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {loadavg,freemem} from 'node:os';
import {identity} from '../../src/prism/intent.mjs';
const url=new URL('../probe-browser.mjs?fixed',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const result=next(path,ctx);
  if(path!==url.href)return result;
  const text=Buffer.from(result.source).toString();
  const start='const snapshot = await verifiedSnapshot({',end="console.log('qtest verified', snapshot.root, snapshot.verifiedBytes);";
  for(const point of [start,end])assert.equal(text.split(point).length,2);
  return {...result,source:text.replace(start,'const began=performance.now();'+start).replace(end,
    'return {verifiedBytes:snapshot.verifiedBytes,root:snapshot.root,workers:navigator.hardwareConcurrency,verifyMs:performance.now()-began};')};
}});
const {probeBrowser}=await import(url).finally(()=>hook.deregister());
const [prior,candidate]=process.argv.slice(2).map(s=>resolve(s));
for(const build of [prior,candidate,candidate,prior]){
  const artifact=readFileSync(join(build,'esm/wasm/wllama.wasm'));
  const startup=identity(readFileSync(join(build,'examples/main/overlay/src/lib/wllama/startup.mjs'),'utf8'));
  const pressure={load:loadavg(),free:freemem()};
  const {output}=await probeBrowser({build,artifact});
  console.log(JSON.stringify({startup,pressure,...output}));
}
