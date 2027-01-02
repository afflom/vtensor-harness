import test from 'node:test';
import assert from 'node:assert/strict';
import {read} from '../tools/headers/verify.mjs';
import {block} from '../tools/occupancy/verify.mjs';
import {compare} from '../tools/ordered/verify.mjs';
import {audit,settle,costs} from '../tools/ordered/settle.mjs';

const root='prism/ordered';
test('lifetime and arithmetic cannot be inferred from file names or launch clocks',()=>{
  const binding=read(root,'binding'),row=read(root,'prefill');
  audit(row,binding);
  const placement=costs(binding);
  assert.equal(placement.ordered.fileBytes,placement.logicalBytes);
  assert.equal(placement.ordered.operandSlices,0);
  assert(placement.volume.operandSlices>placement.ordered.operandSlices);
  for(const key of ['routeMacs','transportColumns','operandPins','proofJobs','proofReturns'])
    assert.throws(()=>audit({...row,counters:{...row.counters,[key]:row.counters[key]+1}},binding));
  assert.throws(()=>audit({...row,provider:'another'},binding));
  assert.throws(()=>audit({...row,scores:[]},binding));
});
test('direct placement must be priced through the full launch under reversed order',()=>{
  const first=block(root,'first'),reverse=block(root,'reverse');
  for(const r of reverse)if(r.arm==='candidate'){
    r.chat.completionMs+=r.wallMs;
    r.wallMs+=r.wallMs;
  }
  assert.equal(compare(first,reverse).eligible,false);
  assert.throws(()=>compare(first,first));
});
test('replay the ordered placement, offline application and verification decision',async()=>{
  assert.match(await settle(root),/^blake3:/);
});
test('fresh source and proof counts close independently of work and occupancy',async()=>{
  const {traffic}=await import('../prism/obligations/traffic.mjs');
  const {resolve}=traffic();
  const row=read(root,'prefill');
  const evidence={...row.counters,leafReads:row.leafReads,sourceBytes:row.sourceBytes};
  const totals=resolve(evidence);
  assert.equal(totals.initialReads+totals.rereads+totals.held,evidence.transportProducts);
  assert.equal(totals.outsideExperts+totals.rereadBytes+evidence.localUniqueBytes,row.sourceBytes);
  assert.throws(()=>resolve({...evidence,proofJobs:evidence.proofJobs+1}));
  assert.throws(()=>resolve({...evidence,localBytes:evidence.sourceBytes+1}));
  assert.throws(()=>resolve({...evidence,localAddressHits:undefined}));
});
