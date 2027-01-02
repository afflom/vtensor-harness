// Preserve the measured driver for the original two arms. Bind the third
// physical partition upstream of the very same timed browser operation.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import assert from 'node:assert/strict';
assert.equal(process.argv[5],'bounded');
const entry=new URL('./trial.mjs',import.meta.url);
const hook=registerHooks({load(url,context,next){
  const r=next(url,context);
  if(url!==entry.href)return r;
  const code=replace(Buffer.from(r.source).toString(),"['gather','family']","['bounded']");
  return {...r,source:"import {bounded} from './bounded.mjs';\n"+
    replace(code,"prepare(graph,trace.counts,arm==='family')","bounded(graph,trace.counts)")};
}});
await import(entry).finally(()=>hook.deregister());
