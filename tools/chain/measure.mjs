import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {lower as predecessor} from '../prefix/site.mjs';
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
    'descendant:{...vector,prompt:[...vector.prompt,winner,trial.next]},extend:{...vector,prompt:[...vector.prompt,winner]}');
  replace('trial:{concurrent,winner:scores[0][0]}','trial:{concurrent,winner:scores[0][0],next:fixture.next}');
  replace('if(prompt===reference.vector.prompt)','if(prompt===reference.vector.prompt&&row.name!=="descendant")');
  return {...result,source};
}});
const {measure}=await import(script);
hook.deregister();
const [build,fixture,...order]=process.argv.slice(2);
const evidence=JSON.parse((await import('node:fs')).readFileSync('prism/prefix/trials.json'));
const next=key=>evidence[key][0].rows.find(r=>r.name==='extend').scores[0][0];
const fixtures={point:{prompt:report.vector.prompt,scores:prior.runs.cold.scores,next:next('point')},
  coding:{prompt:report.coding.prompt,scores:report.coding.native,next:next('coding')}};
for(const name of order){
  assert(['before','after'].includes(name));
  const host=name==='before'?await predecessor():await (await import('./site.mjs')).lower();
  const sample=await measure(resolve(build),host,true,fixtures[fixture]);
  console.log(JSON.stringify(sample));
}
