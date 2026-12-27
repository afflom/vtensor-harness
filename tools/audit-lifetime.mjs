// Read-only audit. File extents, reserved address space, and transfer volume
// are different quantities. Never sum them into a process memory estimate.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
import {browserLimits} from '../src/prism/browser.mjs';
import {readFileSync} from 'node:fs';
import {checkpointHeaders} from './checkpoint-headers.mjs';
import {address,modelKappa} from '../src/prism/admission.mjs';
import {product} from '../src/prism/qwen.mjs';
import {extents,blockInventory,prediction} from '../src/prism/nextn.mjs';
import {paging} from '../src/prism/paging.mjs';
import {embeddingWidth,expertWidth} from '../src/prism/context.mjs';

const [build,log] = process.argv.slice(2);
const trace=readFileSync(log,'utf8').split('\n');
const bind=trace.findIndex(line=>line.includes('qtest plan '));
assert.ok(bind>=0,'Missing browser plan');
const plan=JSON.parse(trace[bind].split('qtest plan ')[1]);
const release=JSON.parse(readFileSync('prism/verification.json'));
assert.equal(release.modelKappa,modelKappa);
assert.equal(plan.root,product.root);
assert.equal(release.weights,plan.root);
const headers=await checkpointHeaders(build);
const first=headers[0].header;
const widths={expert:expertWidth(first,plan.architecture),row:embeddingWidth(first,plan.architecture)};
const roles=Object.entries(paging.tensors).map(([k,v])=>[k,new RegExp(v)]);
const names=new Set(), blocks=blockInventory(first), files={}, inventory=[];
let headerBytes=0, indexBytes=0, retained=0, largestExpertBatch=0;
for(const [shard,{size,header}] of headers.entries()){
  headerBytes+=header.dataStart;
  for(const {t,start,bytes} of extents(header,size,names)){
    const deferred=blocks.deferred(shard,t,start,bytes);
    const role=roles.find(([,pattern])=>pattern.test(t.name))?.[0] ?? 'fixed';
    const key=(deferred?'deferred':'active')+'_'+role;
    const group=files[key]??={count:0,bytes:0};
    group.count++;group.bytes+=bytes;
    const r=new DataView(t.raw.buffer,t.raw.byteOffset,t.raw.byteLength);
    let p=BigUint64Array.BYTES_PER_ELEMENT+Number(r.getBigUint64(0,true));
    const rank=r.getUint32(p,true);p+=Uint32Array.BYTES_PER_ELEMENT;
    const shape=Array.from({length:rank},()=>{const dim=Number(r.getBigUint64(p,true));p+=BigUint64Array.BYTES_PER_ELEMENT;return dim});
    const format=r.getUint32(p,true);
    inventory.push([product.shards[shard].kappa,t.name,start,bytes,shape,format,key]);
    if(role==='fixed') continue;
    indexBytes+=bytes;
    if(deferred) continue;
    const stride=bytes/shape.at(-1);
    assert.ok(Number.isSafeInteger(stride));
    const held=widths[role]*stride;
    retained=Math.max(retained,held);
    if(role==='expert') largestExpertBatch=Math.max(largestExpertBatch,held);
  }
}
assert.deepEqual(blocks.finish(),prediction.roles);
assert.equal(headerBytes+Object.values(files).reduce((s,v)=>s+v.bytes,0),product.size);
assert.deepEqual(plan.roles,prediction.roles);
assert.equal(plan.catalog,product.catalog);
assert.equal(files.active_row.count+files.active_expert.count,plan.tensors);
assert.equal(indexBytes,plan.indexedBytes);
assert.equal(retained,plan.workerBytes);
const {ringOffset,ringSlots,slotBytes}=release.providers.browser.ring;
const wasmPage=new WebAssembly.Memory({initial:1}).buffer.byteLength;
const arenaBytes=Math.ceil((ringOffset+ringSlots*slotBytes)/wasmPage)*wasmPage;
const weightEstimate=product.size-indexBytes+retained+plan.workspaceBytes;
assert.equal(weightEstimate,plan.residentBytes);
function capacities(lines,provider){
  const result={};
  for(const line of lines){
    const match=line.match(/(\S+)\s+(model|KV|RS|compute|output) buffer size\s*=\s*([\d.]+) MiB/);
    if(!match || (match[1]!==provider && !(match[1]==='CPU' && match[2]==='output'))) continue;
    (result[match[2]]??=[]).push(Number(match[3]));
  }
  for (const kind of ['model','KV','RS','compute','output']) assert.ok(result[kind]?.length,'Missing '+provider+' '+kind);
  return result;
}
// The upper bound comes from the linked module, independently of device RAM.
// Read Binaryen's declarations as a stream so the function bodies are not retained.
const artifact=join(build,'esm/wasm/wllama.wasm');
assert.equal(createHash('sha256').update(readFileSync(artifact)).digest('hex'),release.wasmSha256);
const dis=spawn('wasm-dis',[artifact,'-o','-'],{stdio:['ignore','pipe','inherit']});
const completion=once(dis,'close');
const imports=[];
for await(const line of createInterface({input:dis.stdout})){
  const match=line.match(/\(import "env" "memory" \(memory \S+ (\d+) (\d+) shared\)\)/);
  if(match) imports.push(match);
}
assert.equal((await completion)[0],0);
assert.equal(imports.length,1,'Expected one shared env.memory with a maximum');
const linearMemoryMaxBytes=Number(imports[0][2])*wasmPage;
assert.ok(linearMemoryMaxBytes<=2**browserLimits.addressBits);
const initial=capacities(trace.slice(bind),'CPU');
const native=capacities(trace.slice(0,bind),'vTensor');
const geometry=trace.slice(bind).map(l=>l.match(/context starts at (\d+) cells, logical context (\d+)/)).filter(Boolean);
assert.equal(geometry.length,1);
const initialCells=Number(geometry[0][1]),logicalCells=Number(geometry[0][2]);
assert.equal(logicalCells,product.context);
assert.equal(logicalCells,plan.context);
assert.ok(initialCells>0 && initialCells<=logicalCells);
// Cross-check logical bytes per cell against the full native virtual reservation.
// The log values have MiB precision to two decimal places.
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const projectedFullKvMiB=sum(initial.KV)*logicalCells/initialCells;
assert.equal(projectedFullKvMiB,sum(native.KV));
const kvResidentBytes=release.coding.costs.kvResidentBytes;
assert.ok(kvResidentBytes<=release.coding.costs.kvReservedBytes);
assert.equal(kvResidentBytes+release.coding.costs.residentBytes,release.coding.costs.poolLiveBytes);
const context={initialCells,logicalCells,linearMemoryMaxBytes,projectedFullKvMiB,kvResidentBytes,
  kvAloneExceedsAddressSpace:projectedFullKvMiB*2**20>linearMemoryMaxBytes};
const costs=release.coding.costs;
const {verificationBytes,transportReservedBytes,transportPeakBytes,graphCapacityBytes,graphFixedBytes,
  graphOutputBytes,graphBytes,graphScratchBytes,graphSamplerBytes,graphExtraBytes,poolCapacityBytes,poolReservedBytes,
  wasmCommittedBytes,runtimeBytes,runtimePeakBytes,wasmTailBytes}=costs;
assert.equal(costs.arenaBytes,arenaBytes);
assert.equal(wasmCommittedBytes,runtimeBytes+poolReservedBytes);
assert.equal(graphCapacityBytes,graphBytes+graphScratchBytes+graphSamplerBytes+graphExtraBytes+poolCapacityBytes);
assert.ok(graphOutputBytes<=graphFixedBytes && transportPeakBytes<=transportReservedBytes);
console.log(JSON.stringify({
  modelKappa,weights:product.root,inventoryKappa:address(inventory),checkpointBytes:product.size,
  tensors:names.size,headerBytes,files,
  browser:{indexBytes,retained,workspaceBytes:plan.workspaceBytes,weightEstimate,arenaBytes,
    admissionBytes:weightEstimate-retained+arenaBytes+verificationBytes+transportReservedBytes,largestExpertBatch,
    external:{verificationBytes,transportReservedBytes,transportPeakBytes},
    plan:{graphCapacityBytes,graphFixedBytes,graphOutputBytes,graphBytes,graphScratchBytes,graphSamplerBytes,graphExtraBytes,poolCapacityBytes},
    settlement:{wasmCommittedBytes,runtimeBytes,runtimePeakBytes,wasmTailBytes,poolReservedBytes},
    initialCapacityMiB:initial,context,
    coding:{localBytes:costs.localBytes,gatheredBytes:costs.gatheredBytes,retainedAfter:costs.residentBytes}},
  native:{initialCapacityMiB:native},
  physicalPeakBytes:null
},null,2));
