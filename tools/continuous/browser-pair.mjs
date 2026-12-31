// Change only the browser host bindings. Keep the worker, WASM, input,
// checker and physical checkpoint fixed. Both observations start fresh.
import {build} from 'esbuild';
import {mkdirSync,readFileSync,rmSync,mkdtempSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {probeBrowser} from '../probe-browser.mjs';
import {deployed} from '../equations/verify.mjs';
import {verifyModule} from '../worker-identity.mjs';
import {lower} from './site.mjs';
import reference from '../../prism/verification.json' with {type:'json'};
import service from '../../prism/continuous/result.json' with {type:'json'};
import release from '../../prism/continuous/browser.json' with {type:'json'};
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {verify} from './verify.mjs';

const overlay='examples/main/overlay/src/lib/wllama';
const {vector,coding,modelKappa}=reference;
export async function variants(){
  const baseline={};
  for(const [name,entry] of Object.entries({'startup':'pages/startup.mjs','weight-reader':'src/host/weight-reader.mjs'})){
    const result=await build({entryPoints:[entry],write:false,format:'esm',bundle:true,platform:'browser'});
    baseline[name]=result.outputFiles[0].text;
  }
  const {compiled,modules}=await lower();
  assert.deepEqual(modules,release.binding.modules);
  return [baseline,compiled];
}
async function measure(build,bindings){
  const root=mkdtempSync(join(tmpdir(),'prism-binding-'));
  const link=name=>symlinkSync(join(build,name),join(root,name));
  try{
    mkdirSync(join(root,overlay),{recursive:true});
    const ui='examples/main/.build/ui/apps/chat';
    mkdirSync(join(root,ui),{recursive:true});
    for(const name of ['esm','check-gguf.mjs',ui+'/node_modules',overlay+'/shards.mjs',overlay+'/harness.wasm'])link(name);
    const artifact=deployed();
    assert.deepEqual(verifyModule(root,modelKappa),release.worker);
    const rows=[];
    for(const host of [...bindings,...bindings.toReversed()]){
      for(const [name,source] of Object.entries(host))writeFileSync(join(root,overlay,name+'.mjs'),source);
      const begin=performance.now();
      let start,verified,completed;
      function trace(text){
        const now=performance.now();
        if(text.startsWith('qtest verify '))start=now;
        if(text.startsWith('qtest verified '))verified=now;
        if(text.startsWith('qtest completed '))completed=now;
      }
      const {output,unused}=await probeBrowser({build:root,artifact,vector,tokens:coding.prompt,trace});
      assert.deepEqual(unused,[]);
      const {result,elapsedMs,receipt}=output.prefill;
      const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
      assert.deepEqual(scores,coding.native);
      assert.equal(receipt.modelKappa,modelKappa);
      assert.equal(receipt.costs.unconfirmed,0);
      const {sourceBytes,localMicros,hashMicros,leafReads,firstVerifyBytes,firstInstallBytes,transportPeakBytes}=receipt.costs;
      const row={host:identity(host),workers:output.activation.workers,usage:receipt.usage,scores:identity(scores),
        elapsedMs,verifyMs:verified-start,throughResultMs:completed-begin,
        sourceBytes,localMicros,hashMicros,leafReads,firstVerifyBytes,firstInstallBytes,transportPeakBytes};
      rows.push(row);
      console.error(JSON.stringify(row));
    }
    return rows;
  }finally{rmSync(root,{force:true,recursive:true});}
}
export async function plan(rows,bindings){
  assert.deepEqual(rows.map(r=>r.host),[...bindings,...bindings.toReversed()].map(x=>identity(x)));
  assert.notEqual(rows[0].host,rows[1].host);
  for(const row of rows){
    assert.deepEqual(row.usage,release.runs.prefill.usage);
    assert.equal(row.scores,identity(coding.native));
    for(const key of ['sourceBytes','firstVerifyBytes','firstInstallBytes','leafReads','workers']){
      assert(row[key]>0&&row[key]===rows[0][key]);
    }
    assert(row.elapsedMs>0&&row.verifyMs>0&&row.throughResultMs>row.elapsedMs+row.verifyMs);
  }
  const source=readFileSync(new URL(import.meta.url),'utf8');
  const steps=[{id:'bindings',payloadKappa:identity([source,await verify('prism/continuous')]),requires:[]}];
  for(const [i,row] of rows.entries())steps.push({id:'fresh-'+i,payloadKappa:identity(row),requires:[steps.at(-1).id]});
  return {action:'create',initialCredits:service.build.credits,steps};
}
if(import.meta.main){
  const path='prism/continuous/browser-pair.json';
  const bindings=await variants();
  if(process.argv[2]){
    const rows=await measure(resolve(process.argv[2]),bindings);
    const receipt=await issue(await plan(rows,bindings));
    writeRecord(path,{rows,receipt});
  }
  const {rows,receipt}=JSON.parse(readFileSync(path));
  console.log(check(await plan(rows,bindings),receipt));
}
