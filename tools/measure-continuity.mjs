// Reconstruct only disclosed matching adjacent gate/up selections. Each
// call uses deterministic fresh Q8 input. No prompts or weights are exported.
import {checkpointHeaders} from './checkpoint-headers.mjs';
import layout from '../prism/tensor-layout.json' with {type:'json'};
import { readFileSync, readSync, openSync, closeSync } from 'node:fs';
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

const projections=layout.layout.filter(d=>d.projection);
const first=projections.find(d=>d.projection.index===0);
const next=projections.find(d=>d.projection.family===first.projection.family && d.projection.index===1);
assert.equal(layout.root,sample.weights);
const dependencies=new Map();
let routes=0;
for(const [i,row] of sample.groups.entries()){
  const sibling=sample.groups[i+1];
  if(!sibling || row.length!==sibling.length || !row.every((j,k)=>
    records[j].name===first.name && records[sibling[k]].name===next.name &&
    records[j].ordinal===records[sibling[k]].ordinal))continue;
  for(const index of [...row,...sibling]){
    if(!dependencies.has(index)) dependencies.set(index,[]);
    dependencies.get(index).push(i);
  }
  routes++;
}
assert.ok(routes);
const stride=records[dependencies.keys().next().value].stride;
const headers=await checkpointHeaders(build);
const dims=[first,next].map(({name})=>{
  const {raw}=headers.flatMap(({header})=>header.tensors).find(t=>t.name===name);
  const data=Buffer.from(raw);
  const rank=Number(data.readBigUInt64LE())+BigUint64Array.BYTES_PER_ELEMENT;
  assert.equal(data.readUInt32LE(rank),first.rank);
  return Array.from({length:first.rank},(_,j)=>Number(data.readBigUInt64LE(rank+Uint32Array.BYTES_PER_ELEMENT+BigUint64Array.BYTES_PER_ELEMENT*j)));
});
assert.deepEqual(...dims);
const [[width,rows]]=dims;
assert.equal(width,release.geometry.embedding_length);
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

const dir=process.argv[3];
const encoded=n=>{const b=Buffer.alloc(Uint32Array.BYTES_PER_ELEMENT);b.writeUInt32LE(n);return b;};
const digest=id=>Buffer.from(id.split(':')[1],'hex');
const toKappa=file=>kappa(readFileSync(file));
const sources=Object.fromEntries(['prism/products/continuity.rs','prism/products/ordered.rs','prism/products/symbols.rs',
  'prism/products/disclosed.rs','prism/products/rows.rs','prism/products/packed.rs','prism/products/grid.bin',
  'native/packed.rs','tools/packed.patch','tools/leaf-x86.rs','tools/packed-simd.rs',
  'tools/build-continuity.sh','tools/measure-continuity.rs','tools/measure-simd.rs','tools/measure-continuity.mjs',
  'prism/tensor-layout.json','prism/route-sample.json'].map(f=>[f,toKappa(f)]));
const basis=sources['prism/products/grid.bin'];
const program=kappa(Buffer.from(JSON.stringify(sources)));
const start=performance.now();
const input=Buffer.concat([digest(sample.weights),digest(basis),digest(program),encoded(rows),
  ...[...dependencies].flatMap(([index,uses])=>[digest(records[index].id),encoded(uses.length),...uses.map(encoded),read(records[index])])]);
const loadMs=performance.now()-start;
const exe=join(dir,'run'),binary=readFileSync(exe+'.wasm');
const {words:referenceWords,...native}=JSON.parse(execFileSync(exe,[width,stride].map(String),{input,maxBuffer:input.byteLength}));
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
  const {words,...measurements}=await page.evaluate(async({width,stride})=>{
    const {instance:{exports:guest}}=await WebAssembly.instantiateStreaming(fetch('/route.wasm'),{host:{millis:()=>performance.now()}});
    const bytes=await (await fetch('/weights')).arrayBuffer();
    const start=guest.reserve(bytes.byteLength);
    new Uint8Array(guest.memory.buffer,start,bytes.byteLength).set(new Uint8Array(bytes));
    const at=guest.run(width,stride);
    return JSON.parse(new TextDecoder().decode(new Uint8Array(guest.memory.buffer,at,guest.length())));
  },{width:release.geometry.embedding_length,stride});
  assert.deepEqual(words,referenceWords);

  chromiumTrial={version:browser.version(),module:kappa(binary),...measurements};
}finally{await browser.close();}

const reference=Buffer.alloc(referenceWords.length*Uint32Array.BYTES_PER_ELEMENT);
referenceWords.forEach((word,i)=>reference.writeUInt32LE(word,i*Uint32Array.BYTES_PER_ELEMENT));
function summarize(result) {
  const {leaves,...durations}=result;
  assert.equal(leaves.length,dependencies.size);
  assert.equal(result.requests*rows,referenceWords.length);
  const byUse={};
  for(const [uses,setup,encoded,resident,storage,published,first,bought] of leaves){
    const group=byUse[uses]??={count:0,setupNs:0,encodedNs:0,residentNs:0,fusedNs:0,beneficial:0};
    group.count++; group.setupNs+=setup;group.encodedNs+=encoded;group.residentNs+=resident;group.beneficial+=bought;
    group.fusedNs+=published+(resident-first);
    assert.equal(storage,leaves[0][4]);
  }
  return {...durations,fusedNs:result.firstAndPublishNs+(result.retainedNs-result.firstRetainedNs),preparedBytesPerLeaf:leaves[0][4],byUse};
}
console.log(JSON.stringify({weights:sample.weights,basis,program,sources,source:'Verified gate and up leaves with matching adjacent ordinal selections. Synthetic Q8 operands per route.',
  width,rows,stride,routes,views:dependencies.size,readAndVerifiedBytes:stride*dependencies.size,loadMs,
  verifiedWords:referenceWords.length,output:kappa(reference),native:{module:toKappa(exe),...summarize(native)},chromium:summarize(chromiumTrial)},null,2));
