import assert from 'node:assert/strict';
import {compare as paired,verifySample} from '../prices/observe.mjs';
import {names} from './lower.mjs';

// Keep the chronological evidence. The existing paired verifier expects
// candidate-control then control-candidate. Orient each mirrored pair
// for that verifier only. Every observed sample has exactly one vote.
export function compare(workloads){
  const inputs={};
  for(const name of ['generation','prefill']){
    const rows=workloads[name];
    const block=[true,false,false,true];
    assert.equal(rows.length,2*block.length);
    const first=rows.slice(0,block.length),second=rows.slice(block.length);
    for(const [i,r] of second.entries()){
      assert.equal(r.module,first[block.indexOf(!block[i])].module);
    }
    for(const row of rows)assert(!Object.hasOwn(row,'dispatch'));
    inputs[name]=first.concat(second.map((_,i)=>second[i^1]));
  }
  return paired(inputs);
}

const zero=()=>Object.fromEntries(names.map(k=>[k,0]));
export function difference(run,prior=zero()){
  const {dispatch,pins}=run;
  assert.deepEqual(Object.keys(dispatch).sort(),names.toSorted());
  const delta=zero();
  for(const key of names){
    delta[key]=dispatch[key]-prior[key];
    assert(Number.isFinite(dispatch[key])&&delta[key]>=0,key);
    if(!key.endsWith('Us'))assert(Number.isSafeInteger(dispatch[key]));
  }
  assert.equal(delta.observed+delta.projections,delta.groups);
  assert.equal(delta.experts,pins.transportProducts);
  assert.equal(delta.columns,pins.transportColumns);
  assert(delta.tiles>=delta.experts&&delta.columns>=delta.experts&&delta.experts>=delta.groups);
  assert.equal(delta.projections>0,delta.experts>0);
  if(!delta.observed)assert.equal(delta.joinUs+delta.ownerUs,0);
  if(!delta.experts)assert.deepEqual(delta,zero());
  // The three intervals are serial on the gather owner. Delivery costs,
  // proof CPU and overlapping transport are NOT additional wall time.
  const otherUs=run.elapsedMs*1000-delta.ownerUs-delta.joinUs-delta.gatherUs;
  assert(otherUs>=0);
  return {...delta,otherUs};
}
export function history(sample){
  verifySample(sample);
  let prior=zero();
  const timeline={};
  for(const [name,run] of Object.entries(sample.runs)){
    timeline[name]=difference(run,prior);
    prior=run.dispatch;
  }
  return timeline;
}

// Retain the price dimensions even when one image is faster. The
// provider's transport peak can overlap runtime occupancy. Never add
// them or convert either to an estimated duration.
export function costs(workloads,selection){
  const result={};
  for(const [name,rows] of Object.entries(workloads)){
    const summarize=which=>{
      const records=rows.filter(r=>r.module===selection[which]);
      assert(records.length>0);
      const mean=measure=>records.reduce((n,r)=>n+measure(r),0)/records.length;
      const peak=key=>Math.max(...records.map(r=>r[key]));
      return {
        firstBytes:mean(r=>r.firstReadBytes),
        repeatedBytes:mean(r=>r.withinReadBytes+r.crossReadBytes),
        otherBytes:mean(r=>r.rowProofReads+r.otherSourceBytes),
        readerBytes:mean(r=>r.sourceBytes),
        residentBytes:mean(r=>r.firstResidentBytes+r.withinResidentBytes+r.crossResidentBytes),
        runtimePeakBytes:peak('runtimePeakBytes'),transportPeakBytes:peak('transportPeakBytes'),
        coefficients:mean(r=>r.pins.routeCoefficients),macs:mean(r=>r.pins.routeMacs),
        columns:mean(r=>r.pins.transportColumns),products:mean(r=>r.pins.transportProducts)
      };
    };
    result[name]={control:summarize('control'),candidate:summarize('candidate')};
  }
  return result;
}
