// Exercise the existing numerical suite with the new host binding. The
// arithmetic, checkpoint and all nine expected outcomes belong to RC 13.
import {registerHooks} from 'node:module';
const driver=new URL('../continuous/measure.mjs',import.meta.url);
const binding=new URL('./site.mjs',import.meta.url);
registerHooks({resolve(specifier,context,next){
  if(context.parentURL===driver.href&&specifier==='./site.mjs')return next(binding.href,context);
  return next(specifier,context);
}});
await import(driver);
