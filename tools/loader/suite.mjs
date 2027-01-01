// The existing lifecycle probe compiles and compares both browser modules
// before launching. Use the current stage and its own evidence validator.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {verifySample} from './observe.mjs';
const driver=new URL('../continuous/measure.mjs',import.meta.url);
const stages=new Map([
  [new URL('../pins/site.mjs',import.meta.url).href,new URL('./site.mjs',import.meta.url).href],
  [new URL('../interleave/observe.mjs',import.meta.url).href,new URL('./observe.mjs',import.meta.url).href]
]);
registerHooks({resolve(name,ctx,next){
  if(ctx.parentURL===driver.href&&stages.has(name))return next(stages.get(name),ctx);
  return next(name,ctx);
}});
await import('../interleave/suite.mjs');
verifySample(JSON.parse(readFileSync(process.argv[3])));
