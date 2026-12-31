// Reuse the producer recipe. Authenticate against the actual Linux parent
// even when the latest publication changed only the browser.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const [driver]=process.argv.splice(2,1);
assert(['assemble','bind','contractions'].includes(driver));
const url=new URL('../cohort/'+driver+'.mjs',import.meta.url);
registerHooks({load(path,context,next){
  const result=next(path,context);
  if(path!==url.href)return result;
  const source=Buffer.from(result.source).toString();
  assert(source.includes('prism/activation'));
  return {...result,source:source.replaceAll('prism/activation','prism/cohort')};
}});
await import(url);
