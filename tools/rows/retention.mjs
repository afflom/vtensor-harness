// Keep the real publisher frozen at its verification barrier. Consumers of
// the live row need neither the file nor another export or proof.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const fixture=new URL('../overlap/check.mjs',import.meta.url);
process.argv[3]='check';
registerHooks({load(path,ctx,next){
  const result=next(path,ctx);
  if(path!==fixture.href)return result;
  let source=Buffer.from(result.source).toString();
  function bind(key,value){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  }
  bind("await store.bind(worker('live',[4,5,6,9]));","let snapshots=0;await store.bind(worker('live',[4,5,6]));");
  bind("if(path==='/slots?prism=extent'){","if(path==='/slots?prism=extent'){if(id==='live')snapshots++;");
  bind("const live=store.begin(branch,context(branch,'owner')).then(()=>{",`
  const live=store.begin(parent,context(parent,'owner')).then(settle=>{
    settle({outcome:'ok',usage:{prompt:3,prefill:0,generated:1}});`);
  bind('  await live;',`  await live;
  const read=await store.begin(parent,context(parent,'owner'));
  read({outcome:'ok',usage:{prompt:3,prefill:0,generated:1}});
  assert.equal(snapshots,1);
  mark('read-again');`);
  bind('JSON.stringify({events,publishers:', 'JSON.stringify({events,snapshots,publishers:');
  return {...result,source};
}});
await import('../witness/fixtures.mjs');
