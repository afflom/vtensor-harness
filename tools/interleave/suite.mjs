// Preserve the production worker, chat lease, public vectors and lifecycle
// checks. Only the WASM image and independent measurements may vary.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {dimensions} from './observe.mjs';
const driver=new URL('../continuous/measure.mjs',import.meta.url);
const observation=new URL('./observe.mjs',import.meta.url);
registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL===driver.href&&specifier==='../pins/sample.mjs')return next(observation.href,context);
    return next(specifier,context);
  },
  load(url,ctx,next){
    const result=next(url,ctx);
    if(url===new URL('../probe-browser.mjs?lifecycle',import.meta.url).href){
      const text=Buffer.from(result.source).toString();
      const point='return { result, receipt, elapsedMs };';
      assert.equal(text.split(point).length,2);
      return {...result,source:text.replace(point,'return { result, receipt, elapsedMs, requests: requests.splice(0) };')};
    }
    if(url!==driver.href)return result;
    const keyOptions='probeBrowser({build,artifact,vector,';
    const text=Buffer.from(result.source).toString();
    assert.equal(text.split(keyOptions).length,2);
    const source="import {identity} from '../../src/prism/intent.mjs';\n"+text.replace(keyOptions,keyOptions+'recordRoutes:true,');
    const key='runs[name]={scores,';
    assert.equal(source.split(key).length,2);
    return {...result,source:source.replace(key,key+
      'operands:identity(output[name].requests.flatMap(([stride,keys])=>keys.map(key=>[stride,key]))),'+
      'otherSourceBytes:sourceBytes-receipt.costs.localBytes-receipt.costs.rowProofReads,'+
      '...Object.fromEntries('+JSON.stringify(dimensions)+'.map(k=>[k,receipt.costs[k]])),')};
  }
});
await import('../pins/suite.mjs');
