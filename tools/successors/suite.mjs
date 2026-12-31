// Keep the released numerical suite intact. Instrument the actual two
// lifecycle effects on the verified file-backed checkpoint in Chromium.
import {registerHooks} from 'node:module';
import {checkpointStages} from '../../src/prism/checkpoint-stages.mjs';
import assert from 'node:assert/strict';

async function check(snapshot,gguf,planPages,prepareWeights,checkpointStages){
  const reads=[];
  const parser={...gguf,readHeader(blob){
    reads.push(blob);
    return gguf.readHeader(blob);
  }};
  const original=await planPages(snapshot,parser);
  const sources=new Set(reads);
  const sizes=(await prepareWeights(snapshot,parser)).map(b=>b.size);
  const control=reads.splice(0).length;
  const resolve=checkpointStages(parser,planPages,prepareWeights);
  const stage=resolve(snapshot);
  const plan=await stage.pages();
  const weights=await stage.weights();
  if(JSON.stringify(plan)!==JSON.stringify(original)||
    JSON.stringify(weights.map(b=>b.size))!==JSON.stringify(sizes)||
    reads.some(blob=>!sources.has(blob))||new Set(reads).size!==sources.size)
    throw Error('Changed checkpoint layout or sources');
  const prepared=reads.length;
  if(await resolve(snapshot).pages()!==plan||await resolve(snapshot).weights()!==weights)
    throw Error('Lost checkpoint continuity');
  return {plan,weights,headers:{sources:sources.size,control,prepared,reload:reads.length-prepared,sizes}};
}

const driver=new URL('../continuous/measure.mjs',import.meta.url);
const probe=new URL('../probe-browser.mjs?lifecycle',import.meta.url);
const binding=new URL('./site.mjs',import.meta.url);
registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL===driver.href){
      if(specifier==='./site.mjs')return next(binding.href,context);
      if(specifier==='../probe-browser.mjs')return next(probe.href,context);
    }
    return next(specifier,context);
  },
  load(url,context,next){
    const result=next(url,context);
    if(url!==probe.href&&url!==driver.href)return result;
    let source=Buffer.from(result.source).toString();
    function insert(key,body){
      assert.equal(source.split(key).length,2,key);
      source=source.replace(key,()=>body);
    }
    if(url===probe.href){
      insert('const plan = await planPages(snapshot, gguf);',
        'const {plan,weights,headers}=await ('+check+')(snapshot,gguf,planPages,prepareWeights,'+checkpointStages+');');
      insert('const weights = await prepareWeights(snapshot, gguf);','');
      insert('verifiedBytes: snapshot.verifiedBytes,','headers,verifiedBytes: snapshot.verifiedBytes,');
      insert('const result = await w.createCompletion(opts);',
        'if(lease.cachePrompt===false)opts.cache_prompt=false;const result = await w.createCompletion(opts);');
    }else insert('const proof={weights,','const proof={headers:output.headers,weights,');
    return {...result,source};
  }
});
await import(driver);
