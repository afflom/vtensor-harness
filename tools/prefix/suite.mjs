// Keep the upstream numerical and lifecycle checks. Change only the
// compiler bound by the suite to the new physical access projection.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const suite=new URL('../successors/suite.mjs',import.meta.url);
registerHooks({load(url,context,next){
  const result=next(url,context);
  if(url!==suite.href)return result;
  const source=Buffer.from(result.source).toString();
  const key="const binding=new URL('./site.mjs',import.meta.url);";
  assert.equal(source.split(key).length,2);
  return {...result,source:source.replace(key,"const binding=new URL('../prefix/site.mjs',import.meta.url);")};
}});
await import(suite);
