// Chromium only. Expose the two real preparation functions and count
// ArrayBuffer deliveries in a separate process from the latency trials.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {filenames} from '../probe-browser.mjs';
import {inputs,lower} from './lower.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import layout from '../../prism/cover/layout.json' with {type:'json'};
import {headers} from '../../prism/obligations/headers.mjs';
const work=resolve(process.argv[2]);
const original=inputs(join(work,'control')),target=inputs(join(work,'candidate'));
const {modules,proof}=lower(original);
assert.deepEqual(modules,target);
const parser=readFileSync(join(work,'control/check-gguf.mjs'),'utf8');
assert.equal(layout.compiler,identity({'/gguf.mjs':parser,'/assembly.mjs':original.shards}));
const {chromium}=await import(join(work,'control/examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs'));
const browser=await chromium.launch(),observations={};
try{
  for(const [arm,code] of Object.entries({control:original,candidate:target})){
    const scripts={'/parser.js':parser,'/runtime.js':code.runtime+'\nexport {prepareBlobs,parseHeader};',
      '/stages.js':code.stages,'/assembly.js':code.shards};
    const page=await browser.newPage();
    await page.route('**/*',route=>{
      const {pathname}=new URL(route.request().url());
      if(pathname==='/')return route.fulfill({contentType:'text/html',body:'<input type=file multiple>'});
      if(!Object.hasOwn(scripts,pathname))return route.abort();
      return route.fulfill({contentType:'text/javascript',body:scripts[pathname]});
    });
    await page.goto('http://127.0.0.1/');
    await page.locator('input').setInputFiles(filenames);
    observations[arm]=await page.evaluate(async({arm,binding,layout})=>{
      const {prepareBlobs,prismGguf}=await import('./runtime.js');
      const parser=await import('./parser.js');
      const {checkpointStages}=await import('./stages.js');
      const {prepareWeights}=await import('./assembly.js');
      const test=arm==='candidate';
      const gguf=test?prismGguf:parser;
      const blobs=[...document.querySelector('input').files];
      const files=blobs.map(({size,name})=>({size,metadata:{originalURL:name}}));
      const snapshot={...binding,files,open:async()=>blobs.slice()};
      const sizes=[],actual=Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer=function(){sizes.push(this.size);return actual.call(this);};
      const phases={};
      const done=name=>{phases[name]=sizes.splice(0);};
      const inspect=(m,g)=>Promise.all(blobs.map((b,i)=>g.readHeader(b,m,i)));
      const stages=checkpointStages(gguf,inspect,prepareWeights)(snapshot);
      const sources=await stages.pages();
      const assembled=await stages.weights();
      done('sources');
      const {llm,all}=await prepareBlobs(assembled);
      done('merged');
      const indices=[];
      for(const {blob} of llm)indices.push(test?gguf.index(blob):await parser.readHeader(blob));
      done('indices');
      const again=await stages.weights();
      if(again!==assembled||await stages.pages()!==sources||sizes.length)throw Error('Lost reuse');
      Blob.prototype.arrayBuffer=actual;
      if(llm.length!==all.length||all.length!==layout.output.length)throw Error('Changed role or count');
      function same(a,b){
        if(a===b)return true;
        if(a instanceof Uint8Array)return b instanceof Uint8Array&&a.byteLength===b.byteLength&&a.every((v,i)=>v===b[i]);
        if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
        return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>same(a[k],b[k]));
      }
      for(const [i,f] of blobs.entries())if(!same(sources[i],await parser.readHeader(f)))throw Error('Different source header');
      const output=[];
      for(const [i,{blob,name}] of llm.entries()){
        const ref=await parser.readHeader(blob);
        const key=h=>({dataStart:h.dataStart,tensors:h.tensors.map(({name,offset})=>({name,offset}))});
        if(!same(key(ref),key(indices[i])))throw Error('Writer index does not describe this file');
        const digest=async buf=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),
          x=>x.toString(16).padStart(2,'0')).join('');
        output.push({size:blob.size,name,header:ref.dataStart,alignment:ref.alignment,tensors:ref.tensors.length,
          digest:await digest(await blob.slice(0,ref.dataStart).arrayBuffer())});
        if(test){
          let refused=false;
          try{gguf.index(structuredClone(blob));}catch{refused=true;}
          if(!refused)throw Error('Unissued file resolved');
        }
      }
      return {phases,output,original:sources.map(h=>h.dataStart),merged:assembled[0].size};
    },{arm,binding:headers().binding,layout});
    await page.close();
  }
}finally{await browser.close();}
const {control,candidate}=observations;
assert.deepEqual(control.output,candidate.output);
assert.deepEqual(candidate.output.map(({digest,tensors,...row})=>row),layout.output);
writeRecord(join(work,'results/headers.json'),{proof:identity(proof),observations});
console.log(control.phases,candidate.phases);
