import assert from 'node:assert/strict';
import {openSync,closeSync,readSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {build} from 'esbuild';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {relation} from './relation.mjs';
import {filenames} from '../probe-browser.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import parent from '../../prism/concurrent-products.json' with {type:'json'};
import product from '../../prism/qwen.json' with {type:'json'};
import {replay} from './replay.mjs';
import {lower} from './lower.mjs';

export function fixture(){
  const {routes,operands}=relation();
  const payloads=operands.map(({file,from,end},i)=>{
    const fd=openSync(filenames[file],'r');
    const bytes=Buffer.alloc(end-from);
    try{assert.equal(readSync(fd,bytes,0,bytes.length,from),bytes.length);}
    finally{closeSync(fd);}
    assert.equal(kappa(bytes),parent.coordinates[i]);
    return bytes;
  });
  assert.equal(payloads.length,parent.coordinates.length);
  const stride=payloads[0].length;
  assert(payloads.every(p=>p.length===stride));
  return {data:Buffer.concat(payloads),meta:{coordinates:parent.coordinates,stride,
    routes,width:product.geometry.embedding_length,semantics:identity([parent.program,
      kappa(readFileSync('prism/products/rows.rs'))])}};
}

async function linux(exe,data,meta){
  const child=spawn(exe,[],{stdio:['pipe','pipe','inherit']});
  const exit=once(child,'close');
  const word=Uint32Array.BYTES_PER_ELEMENT;
  const it=child.stdout[Symbol.asyncIterator]();
  let buffer=Buffer.alloc(0);
  async function take(n){
    while(buffer.length<n){
      const {value,done}=await it.next();
      assert(!done,'Truncated physical output');
      buffer=Buffer.concat([buffer,value]);
    }
    const bytes=buffer.subarray(0,n);
    buffer=buffer.subarray(n);
    return bytes;
  }
  const send=args=>child.stdin.write(new Uint8Array(Uint32Array.from(args).buffer));
  send([data.length]);child.stdin.write(data);
  try{
    return await replay(meta,async args=>{
      send([args.length,...args]);
      const n=(await take(word)).readUInt32LE();
      return new Uint32Array(Uint8Array.from(await take(n*word)).buffer);
    });
  }finally{
    send([0]);child.stdin.end();assert.equal((await exit)[0],0);
  }
}

async function browser(buildPath,wasm,data,meta){
  const {chromium}=await import(pathToFileURL(join(buildPath,
    'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
  const bundle=(await build({entryPoints:['tools/frontier/replay.mjs'],bundle:true,
    write:false,platform:'browser',format:'iife',globalName:'trial'})).outputFiles[0].contents;
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage();
    const origin='http://localhost';
    const files=new Map([['/',Buffer.from('<script src="/trial.js"></script>')],
      ['/trial.js',Buffer.from(bundle)],['/weights',data],['/kernel',wasm]]);
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      assert.equal(url.origin,origin);
      const body=files.get(url.pathname);
      if(!body)return route.abort();
      return route.fulfill({body,contentType:url.pathname==='/'?'text/html':
        url.pathname.endsWith('.js')?'text/javascript':'application/octet-stream'});
    });
    await page.goto(origin);
    const outcome=await page.evaluate(async meta=>{
      const bytes=async path=>new Uint8Array(await (await fetch(path)).arrayBuffer());
      const {instance:{exports:e}}=await WebAssembly.instantiate(await bytes('/kernel'));
      const weights=await bytes('/weights');
      const base=e.reserve(weights.length);
      new Uint8Array(e.memory.buffer,base,weights.length).set(weights);
      if(trial.kappa(new Uint8Array(e.memory.buffer,base,weights.length))!==meta.payload)
        throw Error('Browser weight mismatch');
      return trial.replay(meta,args=>{
        const cmd=e.command(args.length);
        new Uint32Array(e.memory.buffer,cmd,args.length).set(args);
        const result=e.run();
        return new Uint32Array(e.memory.buffer,result,e.length()).slice();
      });
    },meta);
    return {version:browser.version(),bundle:kappa(bundle),...outcome};
  }finally{await browser.close();}
}
if(import.meta.main){
  const [dir,buildPath,out]=process.argv.slice(2);
  const {data,meta}=fixture();
  meta.payload=kappa(data);
  const exe=join(dir,'linux/driver'),wasm=readFileSync(join(dir,'browser/driver.wasm'));
  assert.equal(readFileSync(join(dir,'physical.rs'),'utf8'),lower());
  const native=await linux(exe,data,meta);
  const web=await browser(buildPath,wasm,data,meta);
  assert.equal(native.output,web.output);
  writeRecord(out,{program:kappa(Buffer.from(lower())),payload:meta.payload,
    linux:{artifact:kappa(readFileSync(exe)),...native},browser:{artifact:kappa(wasm),...web}});
}
