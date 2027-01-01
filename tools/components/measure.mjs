// A settled unrelated reader followed by two independent prompt disclosures.
// Every input and reference score is from an already admitted host trial.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import {lower as prior} from '../idle/site.mjs';
import {lower} from './site.mjs';
import report from '../../prism/verification.json' with {type:'json'};
const script=new URL('../successors/measure.mjs',import.meta.url);
const hook=registerHooks({load(url,context,next){
  const result=next(url,context);
  if(url!==script.href)return result;
  let source=Buffer.from(result.source).toString();
  function replace(from,to){
    assert.equal(source.split(from).length,2,from);
    source=source.replace(from,()=>to);
  }
  replace('const inputs={cold:vector,','const inputs={other:{...vector,prompt:trial.other},');
  replace('resample:{...vector,logit_bias:{[winner]:false}}','cold:vector');
  replace('if(concurrent)rows.push(...await Promise.all(names.map(run)));',
    'if(concurrent){rows.push(await run(names.shift()));rows.push(...await Promise.all(names.map(run)));}');
  replace('trial:{concurrent,winner:scores[0][0]}','trial:{concurrent,winner:scores[0][0],other:reference.vector.prompt}');
  return {...result,source};
}});
const {measure}=await import(script).finally(()=>hook.deregister());
const [root,...order]=process.argv.slice(2);
const hosts=new Map([['before',await prior()],['after',await lower()]]);
const fixture={prompt:report.coding.prompt,scores:report.coding.native};
assert.notEqual(fixture.prompt[0],report.vector.prompt[0]);
for(const name of order){
  assert(hosts.has(name));
  console.log(JSON.stringify(await measure(resolve(root),hosts.get(name),true,fixture)));
}
