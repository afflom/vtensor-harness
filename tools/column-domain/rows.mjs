// Exercise every admitted strip width, its immediate successor and the
// original boundary. Imports and historical comparison remain unchanged.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {replace} from '../ready/lower.mjs';
import {compile} from './lower.mjs';
const {placement}=compile(JSON.parse(readFileSync(process.argv.pop())));
const driver=new URL('../scaled/rows.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==driver.href)return result;
  let source=replace(Buffer.from(result.source).toString(),
    'const strip=coordinates().bytes;','const strip='+String(placement.width+1)+';');
  source=replace(source,"const {digest}=calls[0](columns,'iq3');",
    "const {digest}=calls[0](columns,'iq3');assert.equal(calls[1](columns,'iq3').digest,digest);");
  return {...result,source};
}});
await import(driver);
