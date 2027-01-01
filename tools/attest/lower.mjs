import {buildSync} from 'esbuild';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,symlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {identity} from '../../src/prism/intent.mjs';
import {lower as parent} from '../components/site.mjs';
import release from '../../prism/components/browser.json' with {type:'json'};

const file=path=>readFileSync(path,'utf8');
function edit(text,match,next){
  assert.equal(text.split(match).length,2,String(match));
  return text.replace(match,()=>next);
}
export function lower(){
  let code=file('src/prism/gather.mjs');
  const slice=(a,b)=>{const i=code.indexOf(a),j=code.indexOf(b,i);assert(i>=0&&j>i);return code.slice(i,j);};
  const computation=slice('      const bytes = new Uint8Array(await Blob.prototype.arrayBuffer.call(blob));','        verified.push(key);');
  const law=`async function readLeaf(blob,key,verify){
    const stride=blob.size,proof=!verify,started=performance.now();
    let hashMicros=0,readMicros;
    ${edit(computation,'if (!proof) {','readMicros=Math.round((performance.now()-started)*1000);if (!proof) {')}
    }
    return {key,bytes,hashMicros,readMicros};
  }`;
  const program=buildSync({stdin:{resolveDir:resolve('src/prism'),contents:
    slice('import { payloadKappa','import { address')+
    "import {payloadReady} from './payload.mjs';\n"+law+`
    payloadReady.then(()=>postMessage({ready:true}),e=>postMessage({error:e.message}));
    self.onmessage=async ({data})=>{
      try{
        const result=await readLeaf(data.blob,data.key,true);
        postMessage(result,[result.bytes.buffer]);
      }catch(e){postMessage({error:e.message});}
    };`},bundle:true,minify:true,write:false,platform:'browser'}).outputFiles[0].text;
  code=edit(code,computation,`      const {bytes,hashMicros:work,readMicros:read}=await team.consume(blob,key,!proof);
      if(bytes.length!==stride)throw Error('Incomplete expert read');
      readMicros=Math.max(readMicros,read);
      hashMicros+=work;
      if(!proof){
`);
  code=edit(code,'let hashMicros = 0;','let hashMicros = 0, readMicros=0;');
  code=edit(code,'return {keys, verified, hashMicros,','return {keys, verified, hashMicros,readMicros,');
  code=edit(code,'Math.max(0,materialized.micros-materialized.hashMicros)','materialized.readMicros');
  const pool=file('tools/attest/lanes.mjs').replace('export function lanes','function lanes');
  return code+'\n'+law+'\n'+pool+'\nconst team=lanes('+JSON.stringify(program)+',readLeaf);export const activate=team.activate,close=team.close;\n';
}
export async function host(){
  const {compiled,...binding}=await parent();
  assert.deepEqual(binding,release.binding);
  let code=compiled['weight-reader'];
  code=edit(code,'function externalMemory(arenaBytes, ringBytes, pages, residentBytes) {',
    'function externalMemory(arenaBytes, ringBytes, pages, residentBytes, threads) {\n  const verifierWidth=pages?.catalog ? Math.min(threads,pages.routingWidth) : 1;');
  code=edit(code,'verificationBytes: verifier_default.bytes + verifier_default.bytes,',
    'verifierWidth,verificationBytes:verifier_default.bytes*(1+verifierWidth),');
  code=edit(code,'capacity, indexed ? pages : null);','capacity, indexed ? pages : null, undefined, options.n_threads);');
  code=edit(code,'capacity, pages, budgets.residentBytes);','capacity, pages, budgets.residentBytes, activation.workers);');
  compiled['weight-reader']=code;
  return {compiled,...binding,modules:{...binding.modules,'weight-reader':identity(code)},attestation:identity(lower())};
}
export function worker(work,root){
  mkdirSync(work);mkdirSync(join(work,'pages'));
  symlinkSync(resolve('node_modules'),join(work,'node_modules'),'dir');
  const entry=join(work,'gather.mjs');
  writeFileSync(entry,lower().replaceAll("from './","from '"+resolve('src/prism')+"/"));
  const bind=join(work,'pages/bind-worker.mjs');
  let code=edit(file('pages/bind-worker.mjs'),'../src/prism/gather.mjs','../gather.mjs');
  code=edit(code,'const worker = original',`const worker = original
  .replace('Module = getWModuleConfig(argMainScriptBlob, argWasmModule);','await PrismFrame.activate(RUN_OPTIONS.prismMemory.verifierWidth); Module = getWModuleConfig(argMainScriptBlob, argWasmModule);')
  .replace('const result = await wllamaExit();','PrismFrame.close();const result = await wllamaExit();')`);
  writeFileSync(bind,code);
  execFileSync(process.execPath,[bind],{cwd:root,stdio:'inherit'});
}
if(import.meta.main){
  const [work,dir]=process.argv.slice(2).map(s=>resolve(s));
  const {compiled,...binding}=await host();
  for(const path of ['overlay','.build/ui/apps/chat']){
    const target=join(dir,'examples/main',path,'src/lib/wllama/weight-reader.mjs');
    assert.equal(identity(file(target)),release.binding.modules['weight-reader']);
    writeFileSync(target,compiled['weight-reader']);
  }
  worker(work,dir);
  writeFileSync(join(dir,'attest.json'),JSON.stringify(binding));
}
