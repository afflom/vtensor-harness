import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {identity} from '../../src/prism/intent.mjs';
export const fields={
  'vtensor.verify.row_bytes':'rowProofBytes',
  'vtensor.verify.row_hits':'rowProofHits',
  'vtensor.verify.row_dispatched_bytes':'rowProofReads',
  'vtensor.verify.row_groups':'rowProofGroups'
};
async function bundle(additions){
  const src='src/telemetry.mjs';
  const marker="'vtensor.worker.verification_us': 'hashMicros',";
  const text=readFileSync(src,'utf8');
  assert.equal(text.split(marker).length,2);
  const contents=text.replace(marker,()=>marker+Object.entries(additions)
    .map(([key,value])=>JSON.stringify(key)+':'+JSON.stringify(value)+',').join(''));
  const {outputFiles:[file]}=await build({stdin:{contents,sourcefile:src,resolveDir:resolve('src')},
    bundle:true,format:'esm',platform:'browser',minify:true,write:false});
  return file.text;
}
export async function telemetry(){
  const original=await bundle({}),next=await bundle(fields);
  if(import.meta.main){
    for(const tree of ['overlay','.build/ui/apps/chat']){
      const file=join(resolve(process.argv[2]),'examples/main',tree,'src/lib/wllama/telemetry.mjs');
      assert.equal(identity(readFileSync(file,'utf8')),identity(original));
      writeFileSync(file+'.next',next,{flag:'wx'});
      renameSync(file+'.next',file);
    }
  }
  return {original:identity(original),next:identity(next),fields};
}
if(import.meta.main)console.log(await telemetry());
