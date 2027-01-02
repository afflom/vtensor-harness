// Inspect browser File lifetimes only on a private disposable fixture.
// This is a readability test. It does not grant a numerical proof.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,statSync,utimesSync,unlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {ordered} from '../../prism/obligations/ordered.mjs';
import {createHash} from 'node:crypto';

const [build,out]=process.argv.slice(2);
const {chromium}=await import(pathToFileURL(resolve(build,
  'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
const code=readFileSync('src/prism/ordered-source.mjs','utf8');
const body='initial',next='changed';
const dir=mkdtempSync(join(tmpdir(),'prism-file-'));
const path=join(dir,'operand');
const model={root:'fixture',size:body.length,shards:[{url:'https://example.org/operand',
  bytes:body.length,sha256:createHash('sha256').update(body).digest('hex')}]};
const plan=ordered(model);
let browser;
try{
  writeFileSync(path,body,{flag:'wx'});
  const before=statSync(path);
  browser=await chromium.launch();
  const page=await browser.newPage();
  await page.setContent('<input type=file webkitdirectory>');
  const select=async()=>{
    await page.locator('input').setInputFiles(dir);
    await page.evaluate(async({code,plan,model})=>{
      const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
      try{
        const {selectPlacement}=await import(url);
        const {blobs:[file]}=selectPlacement(plan,model,document.querySelector('input').files);
        globalThis.hold={file,part:file.slice(0,file.size),assembled:new Blob([file])};
      }finally{URL.revokeObjectURL(url);}
    },{code,plan,model});
  };
  const read=()=>page.evaluate(async()=>{
    const result={};
    for(const [key,file] of Object.entries(globalThis.hold)){
      try{result[key]={bytes:await file.text()};}
      catch(e){result[key]={error:e.name};}
    }
    return result;
  });
  await select();
  const initial=await read();
  for(const r of Object.values(initial))assert.equal(r.bytes,body);
  writeFileSync(path,next);
  // Ensure timestamp change even on a filesystem with coarse resolution.
  utimesSync(path,before.atime,new Date(0));
  const revised=await read();
  await page.setContent('<input type=file webkitdirectory>');
  await select();
  const reopened=await read();
  for(const r of Object.values(reopened))assert.equal(r.bytes,next);
  unlinkSync(path);
  const removed=await read();
  writeFileSync(out,JSON.stringify({browser:browser.version(),initial,revised,reopened,removed},null,2)+'\n',{flag:'wx'});
}finally{
  try{await browser?.close();}finally{rmSync(dir,{recursive:true,force:true});}
}
