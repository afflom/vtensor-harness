// The existing lifecycle probe compiles and compares both browser modules
// before launching. Use the current stage and its own evidence validator.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {verifySample} from './observe.mjs';
export async function measure(base,stage,verifySample){
  const driver=new URL('../continuous/measure.mjs',import.meta.url);
  const stages=new Map([
    [new URL('../pins/site.mjs',import.meta.url).href,new URL('./site.mjs',base).href],
    [new URL('../interleave/observe.mjs',import.meta.url).href,new URL('./observe.mjs',base).href]
  ]);
  registerHooks({
    load(url,ctx,next){
      const result=next(url,ctx);
      if(url!==new URL('../pins/suite.mjs',import.meta.url).href)return result;
      const source=Buffer.from(result.source).toString().replace("import {fields} from './telemetry.mjs';",
        `import {fields as original} from './telemetry.mjs';import {fields as extra} from '../${stage}/lower.mjs';const fields={...original,...extra};`);
      return {...result,source};
    },
    resolve(name,ctx,next){
      if(ctx.parentURL===driver.href&&stages.has(name))return next(stages.get(name),ctx);
      return next(name,ctx);
    }
  });
  await import('../interleave/suite.mjs');
  verifySample(JSON.parse(readFileSync(process.argv[3])));
}
if(import.meta.main)await measure(import.meta.url,'ready',verifySample);
