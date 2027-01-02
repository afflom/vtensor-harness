// Fresh, unmodified Chromium UI. Only the application origin may answer requests.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import fixture from '../../prism/fresh-request.json' with {type:'json'};
const [build,dir,out,host]=process.argv.slice(2);
const certificate=JSON.parse(readFileSync(join(dir,'certificate.json')));
const {chromium}=await import(pathToFileURL(resolve(build,
  'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
const server=host ? null : spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory',
  join(build,'examples/main/dist')],{stdio:['ignore','pipe','ignore']});
let browser;
try{
  const url=host || 'http://127.0.0.1:'+(await once(createInterface({input:server.stdout}),'line'))[0].match(/port (\d+)/)[1]+'/';
  browser=await chromium.launch();
  const context=await browser.newContext();
  const external=[],errors=[],requests=[];
  const modelPath=/\.gguf|prism\.img|headers\.bin|catalog\.json/i;
  context.on('request',r=>{
    if(r.url().startsWith(url))requests.push(r.url().slice(url.length));
    else if(/^https?:/.test(r.url()))external.push(new URL(r.url()).origin);
  });
  const page=await context.newPage();
  page.on('pageerror',e=>{console.error(e.message);errors.push(e.message);});
  page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,220));});
  const opened=performance.now();
  await page.goto(url);
  await page.getByText(/Download & start/).first().waitFor();
  console.log(await page.evaluate(async()=>(await navigator.serviceWorker.ready).scope));
  const open=page.getByRole('button',{name:'Open Prism folder',exact:true});
  await Promise.all([page.waitForNavigation(),open.click()]);
  assert(await page.evaluate(()=>crossOriginIsolated));
  await page.getByText(/Download & start/).first().waitFor();
  await open.waitFor();
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),open.click()]);
  const directories=async()=>page.evaluate(async()=>{
    const names=[];
    for await(const [key,item] of (await navigator.storage.getDirectory()).entries()){
      if(item.kind!=='directory')throw Error('Unexpected initial storage');
      for await(const _ of item.keys())throw Error('Expected an empty cache');
      names.push(key);
    }
    return names;
  });
  const initial=await directories();
  await context.setOffline(true);
  assert(await page.evaluate(()=>!navigator.onLine));
  const selected=performance.now();
  await picker.setFiles(resolve(dir));
  await page.waitForFunction(()=>document.body.innerText.includes('Running locally')||
    document.querySelector('[aria-live] .text-destructive')!==null,null,{timeout:0});
  assert.match(await page.locator('body').innerText(),/Running locally/);
  const ready=performance.now();
  console.log('Image ready',ready-selected);
  const input=page.getByRole('textbox',{name:'Type a message...'});
  const send=page.getByRole('button',{name:'Send',exact:true});
  const stop=page.getByRole('button',{name:'Stop',exact:true});
  const row=page.locator('[aria-label="Assistant message with actions"]');
  assert.equal(await row.count(),0);
  await input.fill(fixture.messages[0].content);
  const submitted=performance.now();
  await send.click();
  await stop.waitFor({state:'visible',timeout:0});
  const done=send.waitFor({state:'visible',timeout:0});
  const matched=await Promise.race([row.filter({hasText:/lambda\s+x:/}).first()
    .waitFor({state:'visible',timeout:0}).then(()=>true),done.then(()=>false)]);
  const expression=performance.now();
  await done;
  const complete=performance.now();
  assert.equal(await row.count(),1);
  const answer=await row.innerText();
  console.log('Visible answer',answer.slice(-300));
  assert.match(answer,/lambda x:\s*x\s*\*\s*3/);
  assert.deepEqual(errors,[]);
  const cached=await page.evaluate(async()=>{
    const files=[];
    for(const key of await caches.keys())for(const req of await (await caches.open(key)).keys())files.push(req.url);
    return files;
  });
  assert(!cached.some(p=>modelPath.test(p)||!p.startsWith(url)));
  assert(await page.evaluate(()=>!navigator.onLine));
  const [directory]=Array.from(readFileSync('src/prism/cells.mjs','utf8')
    .matchAll(/root\.getDirectoryHandle\('([^']+)'/g),match=>match[1]);
  const storage=await page.evaluate(async ({name,initial})=>{
    const locks=new Set((await navigator.locks.query()).held.map(lock=>lock.name));
    const root=await navigator.storage.getDirectory();
    let otherEntries=0;
    const scratch=[],empty=[];
    for await(const [key,item] of root.entries()){
      if(item.kind==='directory'&&initial.includes(key)){
        for await(const _ of item.keys())throw Error('Unexpected cached model data');
        empty.push(key);
        continue;
      }
      if(item.kind!=='directory'||key!==name){otherEntries++;continue;}
      for await(const [id,entry] of item.entries()){
        if(entry.kind!=='file'||!locks.has(key+'/'+id)){otherEntries++;continue;}
        scratch.push((await entry.getFile()).size);
      }
    }
    return {otherEntries,scratch,emptyDirectories:empty.length};
  },{name:directory,initial});
  assert.equal(storage.emptyDirectories,initial.length);
  console.log('Local storage',storage);
  assert.equal(storage.otherEntries,0);
  assert.deepEqual(external,[]);
  assert(!requests.some(p=>modelPath.test(p)));
  await context.setOffline(false);
  await page.goto(url);
  await open.waitFor();
  await page.getByText(/Download & start/).first().waitFor();
  assert.deepEqual(external,[]);
  assert(!requests.some(p=>modelPath.test(p)));
  const result={offline:true,released:true,certificate,external:external.length,modelRequests:0,appCacheEntries:cached.length,storage,
    appMs:selected-opened,activationMs:ready-selected,signatureMs:matched?expression-submitted:null,completionMs:complete-submitted,
    visible:answer.match(/lambda x:\s*x\s*\*\s*3/)[0],requests:requests.length};
  writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(result);
}finally{
  server?.kill();
  await browser?.close();
}
