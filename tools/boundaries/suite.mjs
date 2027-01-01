import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const prior=new URL('../placement/suite.mjs',import.meta.url);
registerHooks({load(url,context,next){
  const result=next(url,context);
  if(url!==prior.href)return result;
  const text=Buffer.from(result.source).toString();
  const key='../placement/site.mjs';
  assert.equal(text.split(key).length,2);
  return {...result,source:text.replace(key,'../boundaries/site.mjs')};
}});
await import(prior);
