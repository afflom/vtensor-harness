// Qualify the same release suite with the asynchronous grant used by the
// HTTP client. Prompt contents and the worker interface are unchanged.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const suite=new URL('../successors/suite.mjs',import.meta.url);
const probe=new URL('../probe-browser.mjs?lifecycle',import.meta.url);
registerHooks({load(url,context,next){
  const result=next(url,context);
  if(url!==suite.href&&url!==probe.href)return result;
  const source=Buffer.from(result.source).toString();
  if(url===probe.href){
    const key='const lease = reader.grant(';
    assert(source.includes(key));
    return {...result,source:source.replaceAll(key,'const lease = await reader.grant(')};
  }
  const key="const binding=new URL('./site.mjs',import.meta.url);";
  assert.equal(source.split(key).length,2);
  return {...result,source:source.replace(key,"const binding=new URL('../components/site.mjs',import.meta.url);")};
}});
await import(suite);
