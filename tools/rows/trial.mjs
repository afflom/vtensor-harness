// Submit the published browser comparison through the unmodified Linux
// HTTP API. The first sampler suppresses the published winner, so copying
// the first response or leaving sampler mutations in logits is observable.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import reference from '../../prism/verification.json' with {type:'json'};
const {task,native}=reference.coding;
const [[winner]]=native;
const url=new URL('../cohort/trial.mjs',import.meta.url);
registerHooks({load(path,context,next){
  const result=next(path,context);
  if(path!==url.href)return result;
  let code=Buffer.from(result.source).toString();
  function replace(pattern,body){
    assert.equal(code.split(pattern).length,2);
    code=code.replace(pattern,()=>body);
  }
  replace('sample(messages,cache_prompt)','sample(controls,cache_prompt)');
  replace('body={messages,cache_prompt','body={...task,...controls,cache_prompt');
  replace('input:identity(messages)','input:identity(task),sampler:identity(controls)');
  replace(/  const messages=\[user[\s\S]*?(?=  const t=performance.now\(\);)/,`
  const branches=[{logit_bias:{[${winner}]:false}},{}];
`);
  replace('readyMs,root,parallel','readyMs,parallel');
  replace('assert.equal(parallel,branches.length);','assert.notEqual(joined[0].visible,joined[1].visible);');
  return {...result,source:'const task='+JSON.stringify(task)+';\n'+code};
}});
await import(url);
