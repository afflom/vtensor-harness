import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {occupancy,endpoint} from '../../prism/obligations/occupancy.mjs';
import reference from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import {replace} from '../ready/lower.mjs';
import {worker} from '../demand/outcomes.mjs';
import {createHash} from 'node:crypto';

export function lower(reader){
  const original=identity(reader);
  assert.equal(original,reference.binding.modules['weight-reader']);
  assert(reader.includes('function proofWidth(pages,workers){return pages?.catalog?Math.min(pages.routingWidth,workers):1;}'));
  assert(reader.includes('issued.frame.lanes=proofWidth(pages,activation.workers);'));
  assert(reader.includes('threads === true && options.n_threads > 1'));
  const {key,source}=occupancy();
  const point='function pageOptions(options, pages) {\n  if (!pages?.tensors) return options;\n  return {\n    ...options,';
  const dispatch='('+endpoint+')('+source+',globalThis.navigator.hardwareConcurrency,pages.routingWidth,options.n_threads)';
  const result=replace(reader,point,point+'\n    n_threads: '+dispatch+',');
  return {result,binding:{key,original,reader:identity(result),dispatch:identity(dispatch),
    wasm:reference.wasmSha256,worker:reference.worker}};
}
export const files=['overlay','.build/ui/apps/chat'].map(p=>'examples/main/'+p+'/src/lib/wllama/weight-reader.mjs');
export function stage(dir){
  assert.deepEqual(worker(dir),reference.worker);
  assert.equal(createHash('sha256').update(readFileSync(join(dir,'esm/wasm/wllama.wasm'))).digest('hex'),reference.wasmSha256);
  const [reader,app]=files.map(name=>readFileSync(join(dir,name),'utf8'));
  assert.equal(identity(app),identity(reader));
  const {result,binding}=lower(reader);
  for(const path of files)writeFileSync(join(dir,path),result);
  return binding;
}
if(import.meta.main)console.log(JSON.stringify(stage(process.argv[2]),null,2));
