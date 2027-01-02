import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadavg,freemem} from 'node:os';
import {resolve as path,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {read,resolve,coordinates,prepare} from './compile.mjs';
import {admission} from './acquisition.mjs';
import {identity} from '../../src/prism/intent.mjs';

const [root,folder,out,arm,destination]=process.argv.slice(2);
assert(['gather','family'].includes(arm));
const trace=read(out,'trace'),map=coordinates(folder);
assert.deepEqual(map,read(out,'map'));
const graph=resolve(trace,map,read(out,'stream'));
assert.deepEqual(graph.results,read(out,'results'));
const planning=performance.now();
const plan=prepare(graph,trace.counts,arm==='family');
const planMs=performance.now()-planning;
const bound=admission(plan);
const pressure=()=>({free:freemem(),load:loadavg()});
const {chromium}=await import(pathToFileURL(path(root,'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
const {outputFiles}=await build({stdin:{contents:`
  import {acquire} from './tools/incidence/acquisition.mjs';
  import {payloadReady,payloadKappa} from './src/prism/payload.mjs';
  window.measure=async(plan)=>{
    await payloadReady;
    const file=document.querySelector('input').files[0];
    const order=[];
    const start=performance.now();
    const stats=await acquire(file,plan,payloadKappa,(key,at,to,size)=>{order.push([at,key,size]);});
    return {order,stats,elapsedMs:performance.now()-start};
  };`,resolveDir:process.cwd()},platform:'browser',write:false,bundle:true,format:'iife'});
const browser=await chromium.launch();
try{
  const page=await browser.newPage();
  await page.setContent('<input type=file>');
  await page.addScriptTag({content:outputFiles[0].text});
  await page.locator('input').setInputFiles(path(folder,'prism.img'));
  await page.context().setOffline(true);
  const cdp=await page.context().newCDPSession(page);
  const before=pressure();
  const initial=await cdp.send('Runtime.getHeapUsage');
  const {order,stats,elapsedMs}=await page.evaluate(plan=>window.measure(plan),plan);
  const final=await cdp.send('Runtime.getHeapUsage');
  const after=pressure();
  for(const [k,v] of Object.entries(bound))assert.equal(stats[k],v);
  const expected=graph.families.flatMap(f=>f.leaves.map(({at,id,start,end})=>[at,graph.records[id].key,end-start]));
  assert.deepEqual(order,expected);
  assert.equal(stats.proofBytes,graph.results.proofBytes);
  assert.equal(stats.checks,trace.counts.proofJobs);
  assert.equal(stats.copied,graph.results.bytes);
  const row={arm,plan:identity(plan),order:identity(order),planMs,elapsedMs,stats,before,after,initial,final};
  writeFileSync(join(out,destination+'.json'),JSON.stringify(row,null,2)+'\n',{flag:'wx'});
  console.log(arm,stats,elapsedMs);
}finally{await browser.close();}
