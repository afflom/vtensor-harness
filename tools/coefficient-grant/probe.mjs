// Restore Chromium's ordinary shared-memory placement in both arms.
// Instrumentation is outside the timed comparison.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';

const probe=new URL('../probe-browser.mjs?coverage',import.meta.url);
let installed=false;
const hook=registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==probe.href)return result;
  const source=replace(Buffer.from(result.source).toString(),'chromium.launch({ headless: true })',
    "chromium.launch({headless:true,ignoreDefaultArgs:['--disable-dev-shm-usage']})");
  installed=true;
  return {...result,source};
}});
await import('../grid-translation/probe.mjs').finally(()=>hook.deregister());
assert(installed);
