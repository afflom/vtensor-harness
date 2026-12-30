// Keep logical loads and gathers separate. Bind the OTel source_runs count
// to the physical worker read cover, including metadata/ring reads.
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {writeRecord} from '../qualify-flows.mjs';

const host='src/host/weight-reader.mjs';
const read=path=>readFileSync(path,'utf8');
function edit(text,old,next){
  assert.equal(text.split(old).length,2,old);
  return text.replace(old,()=>next);
}
export function meter(){
  let source=read(host);
  source=edit(source,'localRuns:0','localRuns:0, localSourceRuns:0');
  source=edit(source,'source.sourceRuns + local.localRuns','source.sourceRuns + local.localSourceRuns');
  source=edit(source,'const {keys, verified, micros, hashMicros}', 'const {keys, verified, micros, hashMicros, sourceRuns}');
  source=edit(source,'!Array.isArray(verified) ||',`!Number.isSafeInteger(sourceRuns) || sourceRuns < Number(keys.length > 0) ||
          sourceRuns > keys.length || !Array.isArray(verified) ||`);
  return edit(source,'loaded = keys.length;', 'loaded = keys.length; local.localSourceRuns += sourceRuns;');
}
function bundle(contents){
  return buildSync({stdin:{contents,sourcefile:host,resolveDir:resolve('src/host')},
    bundle:true,format:'esm',platform:'browser',write:false}).outputFiles[0].text;
}
if(import.meta.main){
  const [ui,out]=process.argv.slice(2);
  const removePaths=s=>s.replace(/^\/\/ .*$/gm,'');
  const paths=['overlay','.build/ui/apps/chat'].map(p=>join(ui,'examples/main',p,'src/lib/wllama/weight-reader.mjs'));
  const before=removePaths(bundle(read(host))),after=bundle(meter());
  for(const path of paths){
    assert(realpathSync(path).startsWith(realpathSync(ui)+'/'),'external overlay');
    assert(removePaths(read(path))===before,'unbound reader');
  }
  for(const path of paths)writeFileSync(path,after);
  writeRecord(out,{input:kappa(Buffer.from(before)),output:kappa(Buffer.from(after))});
}
