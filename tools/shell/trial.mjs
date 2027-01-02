// Compare clean installations at a subpath. Only serving and observation
// change across trials. The page and service worker run without interception.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {extname,resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {paths,verify} from './compile.mjs';
import {identity} from '../../src/prism/intent.mjs';
import prior from '../../prism/volume/stream.json' with {type:'json'};

const [build,site,out,fault]=process.argv.slice(2);
const modules=resolve(build,'examples/main/.build/ui/apps/chat/node_modules');
const {default:mime}=await import(pathToFileURL(resolve(modules,'mime/mime.js')));
const {chromium}=await import(pathToFileURL(resolve(modules,'playwright/index.mjs')));
const root=resolve(site);
const prefix='/vtensor-harness/';
const sha=b=>createHash('sha256').update(b).digest('hex');
const script=readFileSync(resolve(root,'service-worker.js'),'utf8');
const packed=script.startsWith('const __PRISM_RELEASE__=')?verify(root):null;
const files=paths(script);
const bytes=path=>readFileSync(resolve(root,path==='./'?'index.html':path));
const expected=files.map(path=>[path,sha(bytes(path))]);
const corrupt=fault==='image'?packed.image.path:expected.find(([,hash])=>hash===prior.wasmSha256)[0];
let breakInstall=!!fault,release,signal;
const hold=new Promise(r=>{release=r;});
const pending=new Promise(r=>{signal=r;});
const stats={requests:0,bodyBytes:0};
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  const file=resolve(root,path.slice(prefix.length)||'index.html');
  if(!path.startsWith(prefix)||!file.startsWith(root+sep)){res.writeHead(404).end();return;}
  let body;
  try{body=readFileSync(file);}catch{res.writeHead(404).end();return;}
  const bad=breakInstall&&path===prefix+corrupt;
  if(bad){
    signal();
    await hold;
    body[0]^=1;
  }
  stats.requests++;
  stats.bodyBytes+=body.length;
  res.writeHead(200,{'Content-Type':mime.types[extname(file).slice(1)]||'application/octet-stream',
    'Cache-Control':bad?'no-store':'public, max-age=600','Content-Length':body.length});
  res.end(body);
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const url='http://127.0.0.1:'+server.address().port+prefix;
let browser;
try{
  browser=await chromium.launch();
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,180));});
  const button=page.getByRole('button',{name:'Open Prism folder',exact:true});
  const shown=()=>page.getByText(/Download & start/).first().waitFor();
  const report={script:sha(script),version:browser.version(),fault:fault??null};
  if(fault){
    await page.goto(url);
    await Promise.all([pending,shown()]);
    await page.evaluate(async()=>{
      const w=(await navigator.serviceWorker.getRegistration()).installing;
      window.terminal=new Promise(resolve=>w.addEventListener('statechange',()=>{
        if(['redundant','activated'].includes(w.state))resolve(w.state);
      }));
    });
    await button.click();
    release();
    report.terminal=await page.evaluate(()=>window.terminal);
    assert.equal(report.terminal,'redundant');
    await page.getByText(/Prism could not install/).waitFor();
    report.retained=await page.evaluate(()=>caches.keys());
    assert.deepEqual(report.retained,[]);
    breakInstall=false;
  }
  const start=performance.now();
  await page.goto(url);
  await shown();
  await page.waitForFunction(async()=>(await navigator.serviceWorker.getRegistration())?.active?.state==='activated');
  report.readyMs=performance.now()-start;
  await Promise.all([page.waitForNavigation(),button.click()]);
  await shown();
  assert(await page.evaluate(()=>crossOriginIsolated));
  report.isolatedMs=performance.now()-start;
  report.delivery={...stats};
  const cached=await page.evaluate(async base=>{
    const values=[];
    for(const key of await caches.keys()){
      const cache=await caches.open(key);
      for(const req of await cache.keys()){
        const data=await (await cache.match(req)).arrayBuffer();
        const digest=await crypto.subtle.digest('SHA-256',data);
        values.push([req.url.slice(base.length)||'./',new Uint8Array(digest).toHex()]);
      }
    }
    return values;
  },url);
  assert.deepEqual(cached.sort(),expected.sort());
  assert.deepEqual(errors,[]);
  report.cache={entries:cached.length,digest:identity(cached)};
  console.log(report);
  writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
}finally{
  release();
  await browser?.close();
  server.close();
}
