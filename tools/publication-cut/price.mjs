import assert from 'node:assert/strict';
import {classes} from '../../prism/obligations/publication-cut.mjs';
import {relation,fields} from './lower.mjs';
import {elapsed} from '../../prism/obligations/elapsed.mjs';
const {effects}=relation.law;
const {partition:split}=elapsed({request:{acceptance:{}}});
const natural=n=>Number.isSafeInteger(n)&&n>=0;

// Every total below uses only the owner's acceptance clock. A group with
// two simultaneous blockers cannot bill the same interval to both.
export function price(c,leaves,totalUs){
  for(const k of [...Object.values(fields),'routeMacs','routeCoefficients','transportColumns',
    'rankDisplacedBytes','rankRestoredBytes','poolRetiredBytes','operandPlaceMicros','transportWaitMicros',
    'proofJobs','concurrentProofJobs','concurrentProofBytes','localUniqueBytes','localBytes',
    'requestedViews','joinedViews','joinedBytes'])assert(natural(c[k]),k);
  const byRole=Object.fromEntries(Object.keys(classes).map(k=>[k,{
    jobs:c['cut_'+k+'_jobs'],bytes:c['cut_'+k+'_bytes'],exposedUs:c['cut_'+k+'_us']
  }]));
  const spanUs=c.cut_span_us;
  const sum=(names,field)=>names.reduce((s,k)=>s+byRole[k][field],0);
  const all=Object.keys(classes);
  assert.equal(sum(all,'jobs'),leaves);
  assert.equal(leaves,c.requestedViews);
  assert.equal(sum(all,'bytes'),c.localBytes);
  assert.equal(sum(effects.issuedYes,'jobs'),c.joinedViews);
  assert.equal(sum(effects.issuedYes,'bytes'),c.joinedBytes);
  assert.equal(sum(effects.witnessNo,'jobs'),c.proofJobs);
  assert.equal(sum(effects.witnessNo,'bytes'),c.localUniqueBytes);
  assert.equal(sum(effects.peerYes,'jobs'),c.concurrentProofJobs);
  assert.equal(sum(effects.peerYes,'bytes'),c.concurrentProofBytes);
  assert(sum(all,'exposedUs')<=spanUs);
  const exposure={};
  for(const [k,names] of Object.entries(effects)){
    const us=c['cut_'+k+'_us'];
    assert(us>=sum(names,'exposedUs')&&us<=spanUs);
    if(!sum(names,'jobs'))assert.equal(us,0);
    if(!sum(all.filter(x=>!names.includes(x)),'jobs'))assert.equal(us,spanUs);
    exposure[k]=us;
  }
  for(const axis of ['issued','witness','peer'])assert(exposure[axis+'Yes']+exposure[axis+'No']<=spanUs);
  for(const [key,names] of Object.entries(effects))for(const [other,superset] of Object.entries(effects))
    if(names.every(k=>superset.includes(k)))assert(exposure[key]<=exposure[other]);
  const {request:outsideUs}=split({request:totalUs,acceptance:spanUs});
  const {routeMacs,routeCoefficients,transportColumns,rankDisplacedBytes,rankRestoredBytes,poolRetiredBytes,
    operandPlaceMicros,transportWaitMicros,localBytes}=c;
  return {totalUs,spanUs,outsideUs,groups:c.cut_groups,leaves,byRole,exposure,localBytes,routeMacs,
    routeCoefficients,transportColumns,rankDisplacedBytes,rankRestoredBytes,poolRetiredBytes,
    operandPlaceMicros,transportWaitMicros};
}

export function partition(row){
  const {counters:c,atFirst:f,firstLeaves,leafReads}=row;
  const end=Math.round(row.elapsedMs*1000);
  if(row.task==='prefill'){
    assert.equal(f,undefined);
    return {prefill:price(c,leafReads,end)};
  }
  assert.equal(row.task,'stream');
  assert.deepEqual(Object.keys(f),Object.keys(c));
  const first=Math.round(row.firstMs*1000);
  const rest=Object.fromEntries(Object.keys(c).map(k=>[k,c[k]-f[k]]));
  const result={first:price(f,firstLeaves,first),remaining:price(rest,leafReads-firstLeaves,end-first)};
  const whole=price(c,leafReads,end);
  assert.equal(whole.spanUs,result.first.spanUs+result.remaining.spanUs);
  return result;
}
