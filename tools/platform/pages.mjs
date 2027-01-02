// Use the existing folder UI trial at the public origin. Only the Node
// observer is specialized. No requests, model files or page code are replaced.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {replace} from '../ready/lower.mjs';
import {current} from '../continuous/check-site.mjs';
import {verify} from '../shell/compile.mjs';
import released from '../../prism/shell/compiled.json' with {type:'json'};

export async function deployed(base,selected){
  const url=new URL(base);
  assert(url.protocol==='https:'&&url.href===base&&base.endsWith('/'));
  assert.deepEqual(verify('.'),released);
  const assets=current();
  assert.deepEqual(Object.entries(assets).filter(([n])=>n.endsWith('.wasm')).map(([,v])=>v),[selected]);
  for(const [path,expected] of Object.entries(assets)){
    const response=await fetch(new URL(path,url),{cache:'no-store',redirect:'error'});
    assert.equal(response.status,200,path);
    const hash=createHash('sha256');
    for await(const part of response.body)hash.update(part);
    assert.equal(hash.digest('hex'),expected,path);
  }
}

if(import.meta.main){
  const [build,model,out,host]=process.argv.slice(2);
  assert(build&&model&&out&&host,'Expected Wllama tree, model folder, result file and Pages URL');
  const {qualify}=await import('../reader-join/review.mjs');
  const {readerJoin:{selected,receipt}}=await qualify(file=>JSON.parse(readFileSync(file)));
  await deployed(host,selected);
  const target=new URL('../package-source/chat.mjs?pages',import.meta.url);
  const trial=readFileSync(new URL('../shell/trial.mjs',import.meta.url),'utf8');
  const start=trial.indexOf('const cached=await page.evaluate(async base=>');
  const stop=trial.indexOf('assert.deepEqual(cached.sort()',start);
  assert(start>=0&&stop>start);
  const observe=trial.slice(start,stop).replace('const cached=', 'const entries=');
  let installed=false;
  const hook=registerHooks({load(url,ctx,next){
    const result=next(url,ctx);
    if(url!==target.href)return result;
    let source=Buffer.from(result.source).toString();
    source=replace(source,'chromium.launch()', "chromium.launch({ignoreDefaultArgs:['--disable-dev-shm-usage']})");
    source=replace(source,'const initial=await directories();',
      "const initial=await directories();\n"+observe+
      "const {closure}=await import('../platform/cache.mjs');\n"+
      "const deployment=closure(entries,"+JSON.stringify(selected)+");console.log('Cache verified',deployment.cache.entries);");
    source=replace(source,'const result={offline:true,',
      'const result={deployment,receipt:'+JSON.stringify(receipt)+',offline:true,');
    installed=true;
    return {...result,source};
  }});
  try{await import(target.href);}finally{hook.deregister();}
  assert(installed);
}
