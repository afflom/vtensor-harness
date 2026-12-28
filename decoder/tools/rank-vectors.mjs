// Independent byte fixtures. No score, vocabulary or router width is
// compiled into the generated programs.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {rankKey,indexedRank,streamedRank} from '../src/prism/rank-kernel.mjs';
import {lowerRank} from './derive-rank.mjs';
import graph from '../prism/planes-trunk.json' with {type:'json'};
import trunk from '../prism/trunk.json' with {type:'json'};

const [out,dir]=process.argv.slice(2);
const code=lowerRank();
assert.equal(rankKey,code.key);
assert.equal(readFileSync('src/prism/rank-kernel.mjs','utf8'),code.js);
assert.equal(readFileSync('prism/products/rank.rs','utf8'),code.rust);
const read=name=>readFileSync(join(dir,name));
const program=readFileSync(join(out,'check.wasm'));
const {memory,__heap_base,verify_fixture}=new WebAssembly.Instance(new WebAssembly.Module(program)).exports;
const parts=[],records=[],words=Float32Array.BYTES_PER_ELEMENT;
const base=__heap_base.value>>>0;
const bytes=x=>Buffer.from(x.buffer,x.byteOffset,x.byteLength);
const inputs=read('values.bin'),runs=JSON.parse(read('graph.json'));
assert.equal(kappa(inputs),runs.native);
let peak=0;
const provider={
  take(n){peak=Math.max(peak,n*words);return new Float32Array(n);},
  give(x){assert.ok(x instanceof Float32Array);}
};
function check(kind,x,expected){
  const n=x.length,k=expected.length;
  const stable=Uint32Array.from(x.keys()).sort((i,j)=>x[j]-x[i]||i-j).slice(0,k);
  assert.deepEqual(expected,stable);
  assert.deepEqual(indexedRank(x,k),expected);
  for(const order of ['rank','causal']){
    const out=new Uint32Array(k);
    streamedRank(out,k,accept=>{for(let i=n;i-->0;)accept(i,x[i]);},provider,order);
    assert.deepEqual(out,order==='rank'?expected:stable.sort());
  }
  // Scores, reference ordinals, guest output and streamed workspace.
  const required=base+x.byteLength+3*expected.byteLength;
  if(required>memory.buffer.byteLength)
    memory.grow(Math.ceil((required-memory.buffer.byteLength)/65536));
  new Float32Array(memory.buffer,base,n).set(x);
  new Uint32Array(memory.buffer,base+x.byteLength,k).set(expected);
  assert.equal(verify_fixture(base,n,k),1);
  parts.push(bytes(Uint32Array.of(n,k)),bytes(x),bytes(expected));
  records.push({kind,n,k,input:kappa(bytes(x)),result:kappa(bytes(expected))});
}
function view(buffer,Type){
  assert.equal(buffer.byteLength%words,0);
  const copy=Uint8Array.from(buffer);
  return new Type(copy.buffer);
}
const {expert,slot,attention,compression}=trunk.parameters;
for(let offset=0;offset<inputs.length;){
  const x=view(inputs.subarray(offset,offset+=expert*words),Float32Array);
  const ids=view(inputs.subarray(offset,offset+=slot*words),Uint32Array);
  assert.equal(x.length,expert);assert.equal(ids.length,slot);
  check('expert',x,ids);
}
for(const [i,step] of graph.steps.entries()){
  const scores=read('logits.'+i);
  assert.equal(kappa(scores),step.scores);
  check('token',view(scores,Float32Array),Uint32Array.of(step.token));
}
// Stress ambiguous positions independently of checkpoint-specific timings.
const edges=Float32Array.of(-0,0,1,-1,1,-0,2**-149,-(2**-149),0);
for(let k=1;k<=edges.length;k++)
  check('tie',edges,Uint32Array.from(edges.keys()).sort((i,j)=>edges[j]-edges[i]||i-j).slice(0,k));
for(const size of new Set(compression.filter(Boolean))){
  const k=attention.top/size;
  const x=Float32Array.from({length:2*k+1},(_,i)=>Math.sin(i%size));
  check('pool',x,Uint32Array.from(x.keys()).sort((i,j)=>x[j]-x[i]||i-j).slice(0,k));
}
const fixtures=Buffer.concat(parts),path=join(out,'rank-vectors.bin');
writeFileSync(path,fixtures);
const native=Number(execFileSync(join(out,'rank-check'),[path],{encoding:'utf8'}).trim());
assert.equal(native,records.length);
const groups={};
for(const r of records){
  const group=groups[r.kind]??={rows:0,scores:0,winners:0};
  group.rows++;group.scores+=r.n;group.winners+=r.k;
}
console.log(JSON.stringify({law:rankKey,inputs:kappa(fixtures),observations:identity(records),groups,
  streamedScratchPeak:peak,guest:kappa(program),native,wasm:records.length,graph:runs},null,2));
