// Use the unchanged mirrored comparison and current worker telemetry.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import assert from 'node:assert/strict';
assert(['prefill','generation'].includes(process.argv[4]));
const driver=new URL('../scaled/trial.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==driver.href)return r;
  const src=replace(Buffer.from(r.source).toString(),'prism/joins/lifecycle.json','prism/settle/lifecycle.json');
  return {...r,source:replace(src,'../joins/lower.mjs','../settle/lower.mjs')};
}});
await import(driver);
