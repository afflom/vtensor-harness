// Exercise the actual generated view module with an isolated File. The
// worker receives descriptors by structured clone, before backing changes.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,statSync,utimesSync,unlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {identity} from '../../src/prism/intent.mjs';
import {coordinate} from '../../prism/obligations/pitch.mjs';
import {leafDomain} from '../../src/prism/physical-view.mjs';

const workerCode='const {leaf}=('+leafDomain+')('+coordinate()+');'+`
let projections;
onmessage=async({data})=>{
  if(data){
    projections=data;
    postMessage('held');
    return;
  }
  const rows=[];
  for(const grant of projections){
    const values=[];
    for(let offset=0;offset<grant.size;offset+=grant.width){
      try{values.push({value:await leaf(grant,offset,grant.width).text()});}
      catch(e){values.push({error:e.name});}
    }
    rows.push(values);
  }
  postMessage(rows);
};`;

export function verifyHeld(record,owner){
  assert.equal(record.module,owner.modules.volume);
  assert.equal(record.worker,identity(workerCode));
  assert(record.browser);
  const before=[['a','c','e'],['b','d','f'],['a','b','c','d','e','f']];
  const after=before.map(group=>group.map(letter=>letter.toUpperCase()));
  for(const [key,expected] of Object.entries({initial:before,changed:before,reopened:after,removed:after})){
    const rows=record[key];
    assert.equal(rows.length,expected.length);
    for(const [i,row] of rows.entries()){
      assert.equal(row.length,expected[i].length);
      for(const [j,value] of row.entries()){
        if(value.error&&['removed','changed'].includes(key))
          assert(['NotReadableError','NotFoundError'].includes(value.error));
        else assert.deepEqual(value,{value:expected[i][j]});
      }
    }
  }
  return record;
}

if(import.meta.main){
  const work=resolve(process.argv[2]),dir=join(work,'results');
  const module=readFileSync(join(work,'candidate/volume.mjs'),'utf8');
  const owner=JSON.parse(readFileSync(join(dir,'owner.json')));
  const {chromium}=await import(pathToFileURL(join(work,'control',
    'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
  const fixture=mkdtempSync(join(tmpdir(),'view-lifetime-')),path=join(fixture,'file');
  let browser;
  try{
    writeFileSync(path,'abcdef',{flag:'wx'});
    const before=statSync(path);
    browser=await chromium.launch();
    const page=await browser.newPage();
    await page.context().setOffline(true);
    async function open(){
      await page.setContent('<input type=file>');
      await page.locator('input').setInputFiles(path);
      await page.evaluate(async({module,workerCode})=>{
        const url=s=>URL.createObjectURL(new Blob([s],{type:'text/javascript'}));
        const program=url(module),worker=url(workerCode);
        try{
          const {views}=await import(program);
          const file=document.querySelector('input').files[0];
          const domains=[[[0,1],[2,3],[4,5]],[[1,2],[3,4],[5,6]],[[0,6]]];
          const projections=domains.map(runs=>{
            const view=views.source(file,runs);
            return views.grant(view,0,view.size,1);
          });
          globalThis.port?.terminate();
          const port=globalThis.port=new Worker(worker);
          globalThis.exchange=data=>new Promise((resolve,reject)=>{
            port.onmessage=e=>resolve(e.data);
            port.onerror=e=>reject(Error(e.message));
            port.postMessage(data);
          });
          if(await exchange(projections)!=='held')throw Error('Missing grant');
        }finally{URL.revokeObjectURL(worker);URL.revokeObjectURL(program);}
      },{module,workerCode});
    }
    const observe=()=>page.evaluate(()=>exchange(null));
    await open();
    const initial=await observe();
    writeFileSync(path,'ABCDEF');
    utimesSync(path,before.atime,new Date(0));
    const changed=await observe();
    await open();
    const reopened=await observe();
    unlinkSync(path);
    const removed=await observe();
    const record=verifyHeld({browser:browser.version(),module:identity(module),
      worker:identity(workerCode),initial,changed,reopened,removed},owner);
    writeFileSync(join(dir,'held.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'});
  }finally{
    try{await browser?.close();}finally{rmSync(fixture,{recursive:true,force:true});}
  }
}
