// Observe the release loader's actual fixed frame relation. Leave all
// worker checks enabled and never retain file data or submit an input.
import {registerHooks} from 'node:module';
import {resolve,join} from 'node:path';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {verifyModule} from '../worker-identity.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import reference from '../../prism/extent-team/lifecycle.json' with {type:'json'};
const prior=new URL('../placement/trace.mjs',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==prior.href)return r;
  let source=Buffer.from(r.source).toString();
  for(const [key,replacement] of [
    ['../../prism/components/browser.json','../../prism/extent-team/lifecycle.json'],
    ['reply.payload,reply.view]','reply.payload,reply.view,name,blob.size,role??null]']
  ]){
    assert.equal(source.split(key).length,2);
    source=source.replace(key,replacement);
  }
  return {...r,source};
}});
const root=resolve(process.argv[2]);
assert.deepEqual(verifyModule(root,reference.worker.modelKappa),reference.worker);
const binding=JSON.parse(readFileSync(join(root,'pins.json'))).binding;
for(const [name,digest] of Object.entries(binding.modules))
  assert.equal(identity(readFileSync(join(root,'examples/main/overlay/src/lib/wllama',name+'.mjs'),'utf8')),digest);
await import(prior).finally(()=>hook.deregister());
const file=process.argv[3],record=JSON.parse(readFileSync(file));
writeRecord(file,{...record,modules:binding.modules});
