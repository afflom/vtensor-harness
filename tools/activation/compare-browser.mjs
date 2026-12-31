import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {filenames} from '../probe-browser.mjs';
import {lower as baseline} from '../continuous/site.mjs';
import {lower as candidate} from './site.mjs';
import {dictionary} from '../../native/continuous/model.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {product} from '../../src/prism/qwen.mjs';

const {chromium}=await import(pathToFileURL(join(resolve(process.argv[2]),
  'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
const variants=await Promise.all([baseline(),candidate()]);
const bytes=dictionary.fixed.flat().reduce((sum,[a,b])=>sum+b-a,0);
for(const {compiled:{startup},modules} of [...variants,...variants.toReversed()]){
  const server=createServer((req,res)=>{
    const script=req.url==='/startup.mjs';
    res.writeHead(200,{'Content-Type':script?'text/javascript':'text/html',
      'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'});
    res.end(script?startup:'<input type=file multiple>');
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try{
    browser=await chromium.launch({headless:true});
    const page=await browser.newPage();
    let launched=0;
    page.on('worker',()=>launched++);
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.locator('input').setInputFiles(filenames);
    const result=await page.evaluate(async()=>{
      const started=performance.now();
      const {verifiedSnapshot,deployment}=await import('./startup.mjs');
      const model=deployment.defaultModel;
      const files=Array.from(document.querySelector('input').files);
      const source={size:model.size,url:model.url,open:async()=>files,
        files:model.shards.map(s=>({size:s.bytes,metadata:{originalURL:s.url}}))};
      const before=performance.now();
      const receipt=await verifiedSnapshot(source);
      const end=performance.now();
      return {root:receipt.root,bytes:receipt.verifiedBytes,workers:navigator.hardwareConcurrency,
        experts:receipt.experts.size,elapsedMs:end-before,activationMs:end-started};
    });
    assert.equal(result.root,product.root);
    assert.equal(result.bytes,bytes);
    assert.equal(result.experts*dictionary.units,dictionary.coordinates);
    assert.equal(identity(startup),modules.startup);
    console.log(JSON.stringify({...result,launched,startup:modules.startup}));
  }finally{await browser?.close();server.close();}
}
