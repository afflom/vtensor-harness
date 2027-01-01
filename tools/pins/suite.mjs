// Run the complete release lifecycle on the newly generated worker.
// The control release keeps its own historical module identity.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {fields} from './telemetry.mjs';
const prior=new URL('../placement/suite.mjs',import.meta.url);
const driver=new URL('../continuous/measure.mjs',import.meta.url);
registerHooks({load(url,context,next){
  const result=next(url,context);
  if(url!==prior.href&&url!==driver.href)return result;
  let text=Buffer.from(result.source).toString();
  const change=(a,b)=>{
    assert.equal(text.split(a).length,2,String(a));
    text=text.replace(a,()=>b);
  };
  if(url===prior.href)change('../placement/site.mjs','../pins/site.mjs');
  else{
    change("import {verifyModule} from '../worker-identity.mjs';","import {worker as verifyModule} from '../demand/outcomes.mjs';");
    change("import {verifyBrowser} from '../equations/browser.mjs';","import {verifySample} from '../pins/sample.mjs';");
    change('assert.deepEqual(worker,reference.worker);',`const expected=JSON.parse(readFileSync(join(build,'pins.json')));
      assert.deepEqual(worker,expected.proof);`);
    change('const {compiled,...binding}=await lower();','const {compiled,...binding}=await lower();assert.deepEqual(binding,expected.binding);');
    change('runs[name]={scores,',`const pins=Object.fromEntries(${JSON.stringify(Object.values(fields))}.map(key=>[key,receipt.costs[key]]));
      runs[name]={pins,scores,`);
    change('verifyBrowser(proof,artifact);','verifySample(proof);');
  }
  return {...result,source:text};
}});
await import(prior);
