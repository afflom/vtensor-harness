import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
const driver=new URL('../quotient/probe.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==driver.href)return r;
  return {...r,source:replace(Buffer.from(r.source).toString(),'../quotient/lower.mjs','../price-scope/meter.mjs')};
}});
await import(driver);
