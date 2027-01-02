// Specialize the verified image probe at its two binding points and
// reinstate the receiver's original cover settlement, including refusal.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';

const source=name=>new URL('../'+name,import.meta.url).href;
const volume=source('volume-grant/probe.mjs'),scope=source('occupancy/probe.mjs');
const trial=source('cover/trial.mjs?occupancy'),browser=source('probe-browser.mjs?coverage');
const pending=new Set([volume,scope,trial,browser]);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(!pending.delete(url))return r;
  let text=Buffer.from(r.source).toString();
  if(url===volume){
    const old='../volume-grant/site.mjs';
    assert.equal(text.split(old).length,3);
    text=text.replaceAll(old,'../activation-join/site.mjs');
  }
  if(url===scope){
    text=replace(text,"'gap','damage','lifecycle'","'gap','damage','missing','lifecycle'");
    const remove=text.split('\n').filter(line=>line.includes('reader.settleFixed()'));
    assert.equal(remove.length,1);
    text=replace(text,remove[0],'');
  }
  if(url===trial){
    text=replace(text,'prior.wasmSha256','(candidate?binding.wasm:prior.wasmSha256)');
    // Ask the real reader for a numerical lease before its loader starts.
    // Only the receiver barrier is an admissible refusal at this point.
    text=replace(text,"edit(load,'reader.settleFixed();",`edit(load,'let refused=false;
      try{await reader.grant(vector,plan.context);}
      catch(e){if(e.message!=="Missing receiver settlement")throw e;refused=true;}
      if(!refused)throw Error("Premature numerical grant");
      reader.settleFixed();`.replaceAll('\n',' '));
  }
  if(url===browser)text=replace(text,'chromium.launch({ headless: true })',
    "chromium.launch({headless:true,ignoreDefaultArgs:['--disable-dev-shm-usage']})");
  return {...r,source:text};
}});
await import(volume).finally(()=>hook.deregister());
assert.equal(pending.size,0);
