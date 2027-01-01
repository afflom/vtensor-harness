// Keep the same worker, checkpoint and request pair. Vary only the artifact
// passed to the real Chromium provider. The driver records both clocks.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const workload=process.argv[4];
assert(['generation','prefill'].includes(workload));
const driver=new URL('../interleave/trial.mjs',import.meta.url);
const probe=new URL('../probe-browser.mjs?coordinates',import.meta.url);
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==driver.href&&url!==probe.href)return result;
  let source=Buffer.from(result.source).toString();
  function edit(key,value){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  }
  if(url===driver.href){
    edit('prism/pins/lifecycle.json','prism/joins/lifecycle.json');
    edit("import {fields} from '../pins/telemetry.mjs';",
      "import {fields as original} from '../pins/telemetry.mjs';import {fields as added} from '../joins/lower.mjs';const fields={...original,...added};");
    if(workload==='generation'){
      edit('build,artifact,vector,tokens','build,artifact,vector,trial:report.control.vector,tokens');
      edit('parent.runs.prefill','parent.runs.trial');
    }
  }else if(workload==='generation'){
    edit('prefill: await run({ prompt: tokens, cache_prompt: false }), activation','prefill: await run(trial), activation');
  }
  return {...result,source};
}});
await import(driver);
