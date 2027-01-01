import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
const driver=new URL('../settle/trial.mjs?family-grant',import.meta.url);
const harness=new URL('../pins/trial.mjs',import.meta.url);
registerHooks({
  resolve(name,ctx,next){
    if(ctx.parentURL===harness.href&&name==='../../prism/joins/lifecycle.json')
      return next('../../prism/linear-use/lifecycle.json',ctx);
    return next(name,ctx);
  },
  load(url,ctx,next){
    const r=next(url,ctx);
    if(url!==driver.href)return r;
    return {...r,source:replace(Buffer.from(r.source).toString(),'trial(import.meta.url,','trial('+JSON.stringify(import.meta.url)+',')};
  }
});
await import(driver);
