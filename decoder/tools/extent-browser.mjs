// Isolated OPFS trial with a real recurrent layer. The application under
// test is this graph worker, not the production chat or model downloader.
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createReadStream} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import spec from '../prism/decoder-operands.json' with {type:'json'};
import comparison from '../prism/decoder-comparison.json' with {type:'json'};
import {identity} from '../src/prism/intent.mjs';

const [checkout,weights]=process.argv.slice(2);
const {chromium}=await import(pathToFileURL(resolve(checkout,'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
const code=await build({entryPoints:['tools/extent-worker.mjs'],bundle:true,write:false,platform:'browser',format:'esm'});
const prefix='/'+randomUUID()+'/';
const sources=new Map([['decoder','dist/decoder.wasm']]);
for(const {role} of spec.qwen.weights)sources.set('weight/'+role,join(weights,'qwen',role));
for(const i of comparison.qwen.steps.keys())sources.set('input/'+i,join(weights,'qwen',i+'.input'));
const server=createServer((request,response)=>{
  if(!request.url.startsWith(prefix)||request.method!=='GET'){
    response.writeHead(404).end();return;
  }
  const path=request.url.slice(prefix.length);
  response.setHeader('Cache-Control','no-store');
  response.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'");
  if(!path)response.writeHead(200,{'content-type':'text/html'}).end('<!doctype html><title>Prism restart test</title>');
  else if(path==='worker.mjs')response.writeHead(200,{'content-type':'text/javascript'}).end(code.outputFiles[0].contents);
  else if(sources.has(path))createReadStream(sources.get(path)).on('error',()=>response.destroy()).pipe(response);
  else response.writeHead(404).end();
});
const browser=await chromium.launch({headless:true});
try{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:'+server.address().port+prefix);
  const results=[];
  for(const position of comparison.qwen.steps.keys()){
    if(position)await page.reload();
    const result=await page.evaluate(args=>new Promise((resolve,reject)=>{
      const worker=new Worker('worker.mjs',{type:'module'});
      worker.onmessage=({data})=>{worker.terminate();data.error?reject(Error(data.error)):resolve(data.result);};
      worker.onerror=e=>reject(Error(e.message));
      worker.postMessage(args);
    }),{position,pin:results.at(-1)?.address,capacity:process.availableMemory()});
    assert.equal(result.position,position);
    assert.equal(result.successor,comparison.qwen.steps[position].successor);
    if(position)assert.ok(result.restored>0);
    results.push(result);
    console.error('position',position,'restored bytes',result.restored);
  }
  console.log(JSON.stringify({browser:browser.version(),comparison:identity(comparison),results},null,2));
}finally{await browser.close();server.close();}
