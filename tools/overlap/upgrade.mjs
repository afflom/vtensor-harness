// Exercise the established HTTP fixture across a change in the executable
// host, then repeat entirely on the candidate with the streaming producer.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import parent from '../../prism/cohort/result.json' with {type:'json'};
const prior=resolve(process.argv[3]);
assert.equal(createHash('sha256').update(readFileSync(prior)).digest('hex'),parent.build.executableSha256);
process.chdir(resolve(process.argv[2]));
const url=pathToFileURL(resolve('tools/handoff-trial.mjs'));
const hook=registerHooks({load(path,ctx,next){
  const result=next(path,ctx);
  if(path!==url.href)return result;
  let source=Buffer.from(result.source).toString();
  function replace(key,replacement){
    assert.equal(source.split(key).length,2);
    source=source.replace(key,()=>replacement);
  }
  replace('const proc=spawn(binary,',`const update=reload&&!stream;
    const proc=spawn(update?${JSON.stringify(prior)}:binary,`);
  replace('assert.equal(health.modelKappa,modelKappa);',`assert.equal(health.modelKappa,update?
      ${JSON.stringify(parent.build.modelKappa)}:modelKappa);`);
  replace('return sample;',`return {...sample,modelKappa:health.modelKappa};`);
  return {...result,source};
}});
try{await import(url);}finally{hook.deregister();}
