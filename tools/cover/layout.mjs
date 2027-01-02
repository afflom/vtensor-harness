// Record the byte-preserving relationship produced by the actual browser
// assembler and splitter. No tensor data, names or model URLs leave the host.
import assert from 'node:assert/strict';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {filenames} from '../probe-browser.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import model from '../../prism/qwen.json' with {type:'json'};

export async function layout(build){
  const root=resolve(build);
  const {chromium}=await import(pathToFileURL(join(root,'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
  const paths={'/gguf.mjs':'check-gguf.mjs','/assembly.mjs':'examples/main/overlay/src/lib/wllama/shards.mjs'};
  const scripts=Object.fromEntries(Object.entries(paths).map(([k,v])=>[k,readFileSync(join(root,v),'utf8')]));
  assert.equal(scripts['/assembly.mjs'],readFileSync('pages/shards.mjs','utf8'));
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage();
    await page.route('**/*',route=>{
      const {pathname}=new URL(route.request().url());
      if(pathname==='/')return route.fulfill({contentType:'text/html',body:'<input type=file multiple>'});
      if(!Object.hasOwn(scripts,pathname))return route.abort();
      return route.fulfill({contentType:'text/javascript',body:scripts[pathname]});
    });
    await page.goto('http://127.0.0.1/');
    await page.locator('input').setInputFiles(filenames);
    const result=await page.evaluate(async()=>{
      const gguf=await import('./gguf.mjs'),{prepareWeights}=await import('./assembly.mjs');
      const blobs=[...document.querySelector('input').files];
      async function describe(items){
        return Promise.all(items.map(async file=>{
          const {alignment,dataStart}=await gguf.readHeader(file);
          return {size:file.size,header:dataStart,alignment};
        }));
      }
      const files=blobs.map(({size,name})=>({size,metadata:{originalURL:name}}));
      const original=await describe(blobs);
      const assembled=await prepareWeights({files,open:async()=>blobs},gguf);
      if(assembled.length!==1)throw Error('Unresolved assembly domain');
      const split=await gguf.splitBigGguf(assembled[0]);
      const output=await describe(split);
      return {original,output:output.map((f,i)=>({...f,name:split[i].name}))};
    });
    assert.deepEqual(result.original.map(s=>s.size),model.shards.map(s=>s.bytes));
    return {root:model.root,compiler:identity(scripts),...result};
  }finally{await browser.close();}
}
if(import.meta.main)writeRecord(process.argv[3],await layout(process.argv[2]));
