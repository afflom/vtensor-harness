// Treat pre-activation, first content and completion as separate outcomes.
// Never add the nested observations or estimate elapsed work from bytes.
import assert from 'node:assert/strict';
import {select} from '../column-domain/settle.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {identity} from '../../src/prism/intent.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import reference from '../../prism/linear-use/stream.json' with {type:'json'};

export function mount(m){
  assert(Number.isFinite(m.mountMs)&&m.mountMs>0);
  assert.equal(m.imageBytes,pin.volume.size);
  assert.equal(m.catalogBytes,pin.catalogBytes);
  assert.equal(m.headerBytes,pin.headerBytes);
  assert.deepEqual(m.views,model.shards.map(s=>s.bytes));
}
export function order(){
  const block=[false,true,true,false];
  return [...block,...block.map(b=>!b)];
}
const natural=n=>Number.isSafeInteger(n)&&n>=0;
export function audit({stage,stream,clocks},worker){
  mount(stage);
  assert.deepEqual(stream.worker,worker);
  for(const key of ['request','usage','text','wasmSha256'])assert.deepEqual(stream[key],reference[key]);
  assert([stream.runtimePeakBytes,stream.transportPeakBytes,stream.sourceBytes,stream.localBytes]
    .every(n=>natural(n)&&n>0));
  assert(stream.sourceBytes>=stream.localBytes);
  const {readyMs,host,...counts}=clocks;
  assert(Number.isFinite(readyMs)&&readyMs>=stage.mountMs);
  assert(host.load.every(n=>Number.isFinite(n)&&n>=0)&&natural(host.free));
  assert(Object.values(counts).every(natural));
  const {routeMacs,transportColumns,operandPins,operandDrains,openedBytes,openedViews,issuedBytes,
    joinedBytes,withdrawnBytes,transportWaitMicros}=counts;
  assert(routeMacs>0&&transportColumns>0&&operandPins>0&&openedViews>0&&natural(transportWaitMicros));
  assert.equal(operandPins,operandDrains);
  assert.equal(issuedBytes,joinedBytes+withdrawnBytes);
  assert.equal(openedBytes,stream.localBytes);
  assert(stream.firstMs>0&&Number.isFinite(stream.totalMs)&&stream.firstMs<=stream.totalMs);
}

export function resolve(rows,worker){
  const sides=order();
  assert.notEqual(worker.workerSha256,reference.worker.workerSha256);
  assert.equal(rows.length,sides.length);
  assert.equal(new Set(rows.map(r=>identity(r))).size,rows.length);
  const samples=rows.map((row,i)=>{
    const candidate=sides[i];
    audit(row,candidate?worker:reference.worker);
    for(const key of ['routeMacs','transportColumns'])
      assert.equal(row.clocks[key],rows[0].clocks[key]);
    return {candidate,readyMs:row.clocks.readyMs,first:row.stream.firstMs,complete:row.stream.totalMs};
  });
  function rank(xs){
    return select(Object.fromEntries(['first','complete'].map(end=>[end,
      xs.map(({candidate,readyMs,[end]:elapsedMs})=>({candidate,readyMs,elapsedMs,wallMs:readyMs+elapsedMs}))])));
  }
  const all=rank(samples);
  const comparisons={all:all.observations};
  for(let i=0;i<samples.length;i+=2){
    assert.notEqual(samples[i].candidate,samples[i+1].candidate);
    comparisons['omit'+i]=rank(samples.filter((_,j)=>j!==i&&j!==i+1)).observations;
  }
  const gate=compileGate(comparisons)(comparisons);
  return {all,comparisons,gate};
}
