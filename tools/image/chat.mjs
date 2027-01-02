// Fresh, unmodified Chromium UI. Only the application origin may answer requests.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import fixture from '../../prism/fresh-request.json' with {type:'json'};
const [build,dir,out]=process.argv.slice(2);
const certificate=JSON.parse(readFileSync(join(dir,'certificate.json')));
const {chromium}=await import(pathToFileURL(resolve(build,
  'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
const server=spawn('python3',[join(dir,'start.py'),'--no-browser'],{stdio:['ignore','pipe','inherit']});
let browser;
try{
  const [url]=await once(createInterface({input:server.stdout}),'line');
  assert.equal((await fetch(url+'prism.img')).status,404);
  browser=await chromium.launch();
  const context=await browser.newContext();
  const external=[],errors=[],requests=[];
  await context.route('**/*',route=>{
    const path=route.request().url();
    if(path.startsWith(url)){
      requests.push(path.slice(url.length));
      return route.continue();
    }
    external.push(new URL(path).origin);
    return route.abort();
  });
  const page=await context.newPage();
  page.on('pageerror',e=>{console.error(e.message);errors.push(e.message);});
  page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,220));});
  const opened=performance.now();
  await page.goto(url);
  assert(await page.evaluate(()=>crossOriginIsolated));
  const open=page.getByRole('button',{name:'Open Prism image',exact:true});
  await open.waitFor();
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),open.click()]);
  const selected=performance.now();
  await picker.setFiles(resolve(dir,'prism.img'));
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
  assert.equal(context.serviceWorkers().length,0);
  assert.deepEqual(await page.evaluate(async()=>await caches.keys()),[]);
  const [directory]=Array.from(readFileSync('src/prism/cells.mjs','utf8')
    .matchAll(/root\.getDirectoryHandle\('([^']+)'/g),match=>match[1]);
  const storage=await page.evaluate(async name=>{
    const locks=new Set((await navigator.locks.query()).held.map(lock=>lock.name));
    const root=await navigator.storage.getDirectory();
    let otherEntries=0;
    const scratch=[];
    for await(const [key,item] of root.entries()){
      if(item.kind!=='directory'||key!==name){otherEntries++;continue;}
      for await(const [id,entry] of item.entries()){
        if(entry.kind!=='file'||!locks.has(key+'/'+id)){otherEntries++;continue;}
        scratch.push((await entry.getFile()).size);
      }
    }
    return {otherEntries,scratch};
  },directory);
  console.log('Local storage',storage);
  assert.equal(storage.otherEntries,0);
  assert.deepEqual(external,[]);
  for(const file of ['catalog.json','headers.bin'])assert(requests.includes(file));
  assert(!requests.some(p=>/\.gguf|prism\.img/i.test(p)));
  const result={certificate,external:external.length,modelRequests:0,cacheEntries:0,storage,
    appMs:selected-opened,activationMs:ready-selected,signatureMs:matched?expression-submitted:null,completionMs:complete-submitted,
    visible:answer.match(/lambda x:\s*x\s*\*\s*3/)[0],requests:requests.length};
  writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(result);
}finally{
  server.kill();
  await browser?.close();
}
