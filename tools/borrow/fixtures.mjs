// The historical fixtures predate executable admission. Supply the actual
// package entries at their call sites, keeping the worker checks unchanged.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {readObjects} from '../../node_modules/prism-code/src/uorc.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
const read=path=>readFileSync(join(process.argv[2],path));
const [manifest,...parts]=readObjects(gunzipSync(read('.local/build/sea/host.uorc.gz')));
const {entries,graph}=JSON.parse(Buffer.from(manifest));
assert.equal(graph,JSON.parse(read('prism/harness-model.json')).modelKappa);
assert.deepEqual(entries.map(e=>e.kappa),parts.map(p=>kappa(p)));
const hook=registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(!/\/tools\/(cohort\/check|overlap\/(check|cleanup))\.mjs$/.test(new URL(url).pathname))return result;
  const code=Buffer.from(result.source).toString();
  const load=/const \{handoff\}=await import\(.*?\);/;
  assert.equal(code.split(load).length,2);
  return {...result,source:code.replace(load,line=>line.replace('{handoff}','{handoff:admit}')+`
  const handoff=(config,placeholder,...args)=>{
    assert.deepEqual(placeholder,[]);
    return admit(config,${JSON.stringify(entries)},...args);
  };`)};
}});
try{await import(process.argv[3]==='retention'?'../rows/retention.mjs':'../witness/fixtures.mjs');}
finally{hook.deregister();}
