// Use the last complete route's first gate and up matrices as a repeatable
// arithmetic fixture. This is deliberately separate from live request timing.
import { readFileSync, readSync, openSync, closeSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import { filenames } from './probe-browser.mjs';
import model from '../prism/harness-model.json' with {type:'json'};
import catalog from '../prism/experts.json' with {type:'json'};
import sample from '../prism/route-sample.json' with {type:'json'};
import report from '../prism/representation-comparison.json' with {type:'json'};
import release from '../prism/qwen.json' with {type:'json'};

const build=process.argv[2];
assert.ok(build,'Pass the built browser workspace as the first argument');
const {chromium}=await import(pathToFileURL(join(build,'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
assert.equal(sample.weights,catalog.root);
assert.equal(sample.weights,report.weights);
const bytes=Buffer.from(catalog.root.split(':')[1],'hex').length;
const registry=new Map();
for(const [file,shard] of catalog.shards.entries()) {
  for(const {name,start,stride,leaves} of shard.entries) {
    const ids=Buffer.from(leaves,'base64');
    for(let i=0;i<ids.length;i+=bytes) {
      const id='blake3:'+ids.toString('hex',i,i+bytes);
      if(!registry.has(id)) registry.set(id,{file,name,start,stride,ordinal:i/bytes,id});
    }
  }
}
const records=Array.from(registry.values());
const [gate,up]=sample.groups.slice(-report.routed.tensors).slice(0,2)
    .map(row=>row.map(i=>records[i]));
const indices=gate.map(x=>x.ordinal);
assert.equal(indices.length,release.geometry.expert_used_count);
assert.deepEqual(indices,up.map(x=>x.ordinal));
const stride=gate[0].stride;
function read({file,name,start,stride:width,ordinal,id}) {
  assert.equal(stride,width);
  const data=Buffer.alloc(width);
  const fd=openSync(filenames[file],'r');
  try {
    assert.equal(readSync(fd,data,0,width,start+ordinal*width),width,name);
    assert.equal(kappa(data),id);
    return data;
  } finally {closeSync(fd);}
}
assert.ok(gate.every(x=>x.name===gate[0].name && x.name.includes('.ffn_gate_')));
assert.ok(up.every(x=>x.name===gate[0].name.replace('.ffn_gate_','.ffn_up_')));
const operands=[...gate,...up].map(read);
// Weights stay in projection order. Coordinate digests follow the shared
// traversal order, after verification against the checkpoint above.
const coordinates=gate.flatMap((record,i)=>[record.id,up[i].id]);
const input=Buffer.concat([...operands,...coordinates.map(id=>Buffer.from(id.split(':')[1],'hex'))]);
const exe='.local/products/measure-consequences';
mkdirSync('.local/products',{recursive:true});
const program='prism/products/disclosed.rs';
const library='.local/products/libdisclosed.rlib';
execFileSync('rustc',[program,'--edition=2021','-O','--crate-type=rlib','-o',library]);
execFileSync('rustc',['--extern','disclosed='+library,'tools/measure-native.rs','--edition=2021','-O','-o',exe]);
const target=model.facets.desiredState.execution.rowProgram.targets.find(t=>t.startsWith('wasm32-'));
const flags=['--edition=2021','-O','--target',target,'-C','target-feature=+simd128'];
const wasm=exe+'.wasm';
execFileSync('rustc',[program,...flags,'--crate-type=rlib','-o',library+'.wasm.rlib']);
execFileSync('rustc',['tools/measure-simd.rs',...flags,'--extern','disclosed='+library+'.wasm.rlib','--crate-type=cdylib','-o',wasm]);
const {activation,referenceWords,...result}=JSON.parse(execFileSync(exe,[String(release.geometry.embedding_length),String(stride)],{input}));
const binary=readFileSync(wasm);
const browser=await chromium.launch({headless:true});
let chromiumTrial;
try{
  const page=await browser.newPage();
  // Intercept all requests locally. No weights leave the process group.
  await page.route('**/*',route=>{
    switch(new URL(route.request().url()).pathname){
      case '/':return route.fulfill({contentType:'text/html',body:'<title>Prism</title>',
        headers:{'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'}});
      case '/route.wasm':return route.fulfill({contentType:'application/wasm',body:binary});
      case '/weights':return route.fulfill({contentType:'application/octet-stream',body:input});
      default:return route.abort();
    }
  });
  await page.goto('https://prism.invalid/');
  const {activation:codes,referenceWords:words,...measurements}=await page.evaluate(async({width,stride})=>{
    const {instance:{exports:guest}}=await WebAssembly.instantiateStreaming(fetch('/route.wasm'),{host:{millis:()=>performance.now()}});
    const bytes=await (await fetch('/weights')).arrayBuffer();
    const start=guest.reserve(bytes.byteLength);
    new Uint8Array(guest.memory.buffer,start,bytes.byteLength).set(new Uint8Array(bytes));
    const at=guest.run(width,stride);
    return JSON.parse(new TextDecoder().decode(new Uint8Array(guest.memory.buffer,at,guest.length())));
  },{width:release.geometry.embedding_length,stride});
  assert.deepEqual(words,referenceWords);
  assert.deepEqual(codes,activation);
  chromiumTrial={version:browser.version(),module:kappa(binary),...measurements};
}finally{await browser.close();}
assert.equal(referenceWords.length,2*result.rowsMatched);
const reference=Buffer.alloc(referenceWords.length*Uint32Array.BYTES_PER_ELEMENT);
referenceWords.forEach((word,i)=>reference.writeUInt32LE(word,i*Uint32Array.BYTES_PER_ELEMENT));
console.log(JSON.stringify({modelKappa:model.modelKappa,weights:sample.weights,
  program:kappa(readFileSync(program)),
  orderedProgram:kappa(readFileSync('prism/products/ordered.rs')),coordinates,
  symbolProgram:kappa(readFileSync('prism/products/symbols.rs')),
  source:'Last complete recorded decode route, first layer. Deterministic synthetic signed Q8 coordinates.',
  operands:[gate[0].name,up[0].name],indices,stride,matchedWords:referenceWords.length,activationKappa:kappa(Uint8Array.from(activation)),outputKappa:kappa(reference),...result,chromium:chromiumTrial},null,2));
