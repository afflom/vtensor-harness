// Observe only the fixed loader requests issued by a model activation.
// No request, token data or checkpoint contents are recorded.
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {deployed} from '../equations/verify.mjs';
import {verifyModule} from '../worker-identity.mjs';
import release from '../../prism/components/browser.json' with {type:'json'};
import {writeRecord} from '../qualify-flows.mjs';

const url=new URL('../probe-browser.mjs?placement',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=Buffer.from(r.source).toString();
  function bind(key,body){
    assert.equal(s.split(key).length,2,key);
    s=s.replace(key,()=>body);
  }
  bind('readWeight: reader.send','readWeight: observe');
  bind('const options = activation.options;',`
    const spans=new Map(), layout=[];
    const observe=Object.assign(async(blob,offset,size,name,role)=>{
      if(!spans.has(blob))spans.set(blob,spans.size);
      const before=reader.stats();
      const reply=await reader.send(blob,offset,size,name,role);
      const after=reader.stats();
      if(!Array.isArray(offset))layout.push([spans.get(blob),offset,size,reply.buffer.byteLength,
        after.sourceBytes-before.sourceBytes,after.ringRuns-before.ringRuns,after.reusedAddressBytes-before.reusedAddressBytes,reply.payload,reply.view]);
      return reply;
    },reader.send);
    const options = activation.options;`);
  bind(/          if \(fresh\) \{[\s\S]*?(?=\n        \} finally \{)/,`
          return {layout,activation,stats:reader.stats()};`);
  return {...r,source:s};
}});
const {probeBrowser}=await import(url).finally(()=>hook.deregister());
const build=resolve(process.argv[2]);
assert.deepEqual(verifyModule(build,release.worker.modelKappa),release.worker);
const {output,unused}=await probeBrowser({build,artifact:deployed()});
assert.deepEqual(unused,[]);
writeRecord(process.argv[3],output);
