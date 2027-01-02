// Derive the test entry from the sealed volume probe. The new reader and
// worker are identified independently, with the same WASM and score oracle.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import {volume} from './lower.mjs';
const entry=new URL('../volume/probe.mjs',import.meta.url);
const lifecycle=new URL('../linear-use/lifecycle.mjs',import.meta.url);
const site=new URL('../settle/site.mjs',import.meta.url);
const root=process.argv[2];
assert.equal(readFileSync(join(root,'volume.mjs'),'utf8'),volume());
registerHooks({
  resolve(id,ctx,next){
    const result=next(id,ctx);
    if(result.url===site.href)return next(new URL('./site.mjs',import.meta.url).href,ctx);
    return result;
  },
  load(url,ctx,next){
    const result=next(url,ctx);
    if(url!==entry.href&&url!==lifecycle.href)return result;
    let source=Buffer.from(result.source).toString();
    if(url===entry.href)source=replace(source,"readFileSync('src/prism/volume.mjs')",
      "Buffer.from(volumeProgram())"),source="import {volume as volumeProgram} from '../pitch/lower.mjs';\n"+source;
    else source=replace(source,'assert.deepEqual(sample[key],parent[key]);',
      "assert.deepEqual(sample[key],key==='binding'?expected.binding:key==='worker'?expected.proof:parent[key]);")
      .replace('const file=process.argv[3];',"const expected=JSON.parse(readFileSync(join(process.argv[2],'pins.json')));const file=process.argv[3];");
    return {...result,source};
  }
});
await import(entry.href);
