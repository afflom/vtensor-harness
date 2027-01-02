// Lower the admitted snapshot, writer and index as one unit. The record
// lengths of rewritten files come from their actual writers.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';
import {headers} from '../../prism/obligations/headers.mjs';
import {headerDomain} from '../../src/prism/header-domain.mjs';
import {identity} from '../../src/prism/intent.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
const sha=x=>createHash('sha256').update(x).digest('hex');
const worker=s=>sha(JSON.parse(s.match(/^var LLAMA_CPP_WORKER_CODE = (.+);$/m)[1]));
export function lower({runtime,reader,stages,shards,server}){
  assert.equal(sha(runtime),prior.worker.moduleSha256);
  assert.equal(identity(reader),prior.binding.modules['weight-reader']);
  assert.equal(stages,readFileSync('src/prism/checkpoint-stages.mjs','utf8'));
  assert.equal(shards,readFileSync('pages/shards.mjs','utf8'));
  const {binding,coordinate}=headers();
  const domain='var scopes=('+headerDomain+')('+JSON.stringify(binding)+','+coordinate+',parseHeader);';
  const edit=(a,b)=>{runtime=replace(runtime,a,b);};
  const part=(a,b)=>{
    const begin=runtime.indexOf(a),end=runtime.indexOf(b,begin);
    assert(begin>=0&&end>begin);
    return runtime.slice(begin,end);
  };
  edit(part('var readHeader =','var readGgufInfo ='),domain+'\n');
  edit('var readGgufInfo = (blob) => __async(void 0, null, function* () {\n  const h = yield readHeader(blob);',
    'var readGgufInfo = (h) => __async(void 0, null, function* () {');
  edit('var splitBigGguf = (blob) =>','var splitBigGguf = (blob, header) =>');
  edit('  const header = yield readHeader(blob);','');
  const file=part('    return new File(\n      [shardHeader, data],','\n  });');
  edit(file,file.replace('return new File(','return scopes.publish(new File(')
    .replace('    );','    ),shardHeader,group,start);'));
  edit(part('var classifyGguf =','  if (info.arch === "clip")'),
    'var classifyGguf = (header) => __async(void 0, null, function* () {\n  const info = yield readGgufInfo(header);\n');
  edit('const r = yield classifyGguf(draftInp);','const r = yield classifyGguf(yield scopes.acquire(draftInp));');
  edit('  for (const blob of blobsInp) {\n    const r = yield classifyGguf(blob);',
    '  const parsed = new Map();\n  for (const blob of blobsInp) {\n    const h = yield scopes.acquire(blob);\n    parsed.set(blob,h);\n    const r = yield classifyGguf(h);');
  edit('yield splitBigGguf(blobs[0])','yield splitBigGguf(blobs[0],parsed.get(blobs[0]))');
  runtime+='\nexport const prismGguf=Object.freeze({GGUF_SPLIT_CONFIG,GGUF_MAGIC,Writer,readHeader:scopes.source,join:scopes.join,index:scopes.index});\n';
  assert.equal(worker(runtime),prior.worker.workerSha256);
  reader=replace(reader,'const h = await gguf.readHeader(blob);','const h = await gguf.readHeader(blob,cached,shard);');
  reader=replace(reader,'const header = await gguf.readHeader(blob);','const header = gguf.index(blob);');
  shards=replace(shards,'gguf.readHeader(blob)','gguf.readHeader(blob,model,index)');
  shards=replace(shards,'new Blob([writer.finish(first.alignment), ...parts])','gguf.join(writer.finish(first.alignment),parts)');
  const a=stages.indexOf('    const parser='),b=stages.indexOf('    function discard()');
  assert(a>0&&b>a);
  stages=replace(stages,stages.slice(a,b),`    const parser={...gguf,readHeader(blob,scope,index){
      if(!headers||scope!==snapshot)throw Error('Inactive header scope');
      const prior=headers.get(blob);
      if(prior){
        if(prior.index!==index)throw Error('Changed header ordinal');
        return prior.read;
      }
      const read=gguf.readHeader(blob,scope,index);
      headers.set(blob,{index,read});
      return read;
    }};
`);
  server=replace(server,"import * as gguf from './gguf';","import {prismGguf as gguf} from '@wllama/wllama';");
  const modules={runtime,reader,stages,shards,server};
  const addresses=Object.fromEntries(Object.entries(modules).map(([k,v])=>[k,sha(v)]));
  return {modules,proof:{binding,addresses,worker:{...prior.worker,moduleSha256:sha(runtime)},wasm:prior.wasmSha256}};
}
const app='examples/main/.build/ui/apps/chat/src/lib/wllama';
const paths={runtime:'esm/index.js',reader:app+'/weight-reader.mjs',stages:app+'/checkpoint-stages.mjs',
  shards:app+'/shards.mjs',server:app+'/wllama-server.ts'};
export function inputs(root){
  return Object.fromEntries(Object.entries(paths).map(([key,path])=>[key,readFileSync(join(root,path),'utf8')]));
}
export function stage(root){
  const {modules,proof}=lower(inputs(root));
  assert.equal(sha(readFileSync(join(root,'esm/wasm/wllama.wasm'))),proof.wasm);
  for(const [name,path] of Object.entries(paths)){
    writeFileSync(join(root,path),modules[name]);
    if(['reader','shards'].includes(name))writeFileSync(join(root,'examples/main/overlay/src/lib/wllama',path.split('/').at(-1)),modules[name]);
  }
  // Use the same parser singleton in the standalone Chromium oracle.
  writeFileSync(join(root,'check-gguf.mjs'),"import {prismGguf} from './runtime.js';\nexport const {readHeader,join,index,Writer,GGUF_MAGIC,GGUF_SPLIT_CONFIG}=prismGguf;\n");
  return proof;
}
if(import.meta.main)console.log(JSON.stringify(stage(process.argv[2]),null,2));
