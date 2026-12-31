// Use exactly the preceding fresh-browser driver, including its expected
// score and traffic checks. Expose its measurement function in this process.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import {lower as control} from '../continuous/site.mjs';
import {lower} from './site.mjs';
import {writeRecord} from '../qualify-flows.mjs';
const driver=new URL('../continuous/browser-pair.mjs',import.meta.url);
const hooks=registerHooks({load(url,context,next){
  const result=next(url,context);
  if(url!==driver.href)return result;
  const source=Buffer.from(result.source).toString();
  assert(source.includes('async function measure(build,bindings)'));
  return {...result,source:source+'\nexport {measure};\n'};
}});
const {measure,plan}=await import(driver);
hooks.deregister();
const bindings=[(await control()).compiled,(await lower()).compiled];
const rows=await measure(resolve(process.argv[2]),bindings);
await plan(rows,bindings);
writeRecord(process.argv[3],rows);
