// Reuse the linked-image row oracle with reversed pointer order and
// a complete strip before every possible tail. Include both full strips.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const driver=new URL('../scaled/rows.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==driver.href)return result;
  let source=Buffer.from(result.source).toString();
  function edit(key,value){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  }
  edit('const strip=coordinates().bytes;', 'const strip=coordinates().bytes*2;');
  edit('return (count,kind)=>{','ptrs.reverse(); return (count,kind)=>{');
  return {...result,source};
}});
await import(driver.href);
