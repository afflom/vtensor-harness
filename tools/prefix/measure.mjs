import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {lower as predecessor} from '../access/site.mjs';
import report from '../../prism/verification.json' with {type:'json'};
import prior from '../../prism/successors/browser.json' with {type:'json'};
const script=new URL('../successors/measure.mjs',import.meta.url);
const hook=registerHooks({load(url,context,next){
  const result=next(url,context);
  if(url!==script.href)return result;
  let source=Buffer.from(result.source).toString();
  function replace(key,value){
    assert.equal(source.split(key).length,2,key);
    source=source.replace(key,()=>value);
  }
  replace(/extend:\{\.\.\.vector,prompt:[\s\S]*?\[winner\]:false\}\}/,
    'unrelated:{...vector,prompt:trial.unrelated},extend:{...vector,prompt:[...vector.prompt,winner]}');
  replace('trial:{concurrent,winner:scores[0][0]}','trial:{concurrent,winner:scores[0][0],unrelated:fixture.unrelated}');
  replace('if(prompt===reference.vector.prompt)','if(prompt===reference.vector.prompt&&row.name!=="unrelated")');
  return {...result,source};
}});
const {measure}=await import(script);
hook.deregister();
const [build,fixture,...order]=process.argv.slice(2);
const fixtures={point:{prompt:report.vector.prompt,scores:prior.runs.cold.scores,unrelated:report.coding.prompt.slice(0,report.vector.prompt.length)},
  coding:{prompt:report.coding.prompt,scores:report.coding.native,unrelated:report.vector.prompt}};
for(const name of order){
  assert(['before','after'].includes(name));
  const host=name==='before'?await predecessor():await (await import('./site.mjs')).lower();
  const sample=await measure(resolve(build),host,true,fixtures[fixture]);
  console.log(JSON.stringify(sample));
}
