import assert from 'node:assert/strict';
import reference from '../../prism/scaled/rows.json' with {type:'json'};
import {coordinates} from '../interleave/lower.mjs';
import {lower} from './lower.mjs';

// Compare both images against the independent linked IQ3 implementation.
// Keep timing evidence descriptive. Row timings cannot select a release.
export function account(binding,{observations,providers},instructions){
  assert.deepEqual(binding,lower().proof);
  const {bytes}=coordinates();
  const geometry=({suffix,width,rows,leaf})=>({suffix,width,rows,leaf});
  const operands=reference.observations.filter(r=>r.columns===1).map(geometry);
  const required=operands.flatMap(op=>Array.from({length:bytes*2},(_,i)=>({...op,columns:i+1})));
  assert.deepEqual(observations.map(r=>({...geometry(r),columns:r.columns})),required);
  const [control,candidate]=providers.map(p=>p.module);
  assert.equal(providers.length,2);
  assert.equal(control,reference.providers[0].module);
  assert.match(candidate,/^[a-f0-9]{64}$/);
  assert.notEqual(control,candidate);
  const symbols=[...new Set(operands.map(o=>'prism_compact_'+o.suffix))].sort();
  assert.deepEqual(instructions.map(({module,symbol})=>({module,symbol})),
    providers.flatMap(({module})=>symbols.map(symbol=>({module,symbol}))));
  for(const {module,symbol,copies,loads,stores,dots} of instructions){
    const {stats}=providers.find(p=>p.module===module);
    assert.equal(stats[symbol].dot,dots);
    for(const n of [copies,loads,stores,dots])assert(Number.isSafeInteger(n)&&n>=0);
    if(module===control)assert(copies>0&&loads>0&&dots>0);
    else{
      const prior=instructions.find(i=>i.module===control&&i.symbol===symbol);
      assert.equal(dots,prior.dots*binding.order.length);
      assert.equal(copies,0);
      assert.equal(loads,0);
      assert(stores<=prior.stores);
    }
  }
  let scores=0;
  const times=providers.map(()=>0);
  for(const r of observations){
    assert.match(r.digest,/^[a-f0-9]{64}$/);
    scores+=r.rows*r.columns;
    assert.equal(r.times.length,providers.length);
    r.times.forEach((pair,i)=>{
      assert.equal(pair.length,2);
      for(const ms of pair){
        assert(Number.isFinite(ms)&&ms>0);
        times[i]+=ms;
      }
    });
  }
  return {control,candidate,scores,times};
}

// Pair only adjacent launches. Never sum the nested transport or proof
// service clocks into elapsed time. No observations are dropped at admission.
export function differences(rows,identify,control,candidate,measurements){
  const pairs=[];
  for(let i=0;i<rows.length;i+=2){
    const pair=rows.slice(i,i+2);
    assert.equal(pair.length,2);
    const first=identify(pair[0])===candidate;
    const [a,b]=first?pair:pair.reverse();
    assert.equal(identify(a),candidate);
    assert.equal(identify(b),control);
    const deltas={};
    for(const [key,measure] of Object.entries(measurements)){
      const delta=measure(a)-measure(b);
      assert(Number.isFinite(delta));
      deltas[key]=delta;
    }
    pairs.push({first,deltas});
  }
  assert(pairs.length>1);
  const omitOne={};
  for(const key of Object.keys(measurements)){
    const total=pairs.reduce((s,p)=>s+p.deltas[key],0);
    omitOne[key]=pairs.map(p=>(total-p.deltas[key])/(pairs.length-1));
  }
  return {pairs,omitOne};
}

// Prices from the first traversal choose a realization for the second.
// The hindsight minimum describes variation, never an admissible selector.
export function quotes(rows,trial,programs){
  assert.deepEqual(trial.providers.map(p=>p.module),rows.providers.map(p=>p.module));
  assert.deepEqual(trial.observations.map(({times,...r})=>r),rows.observations.map(({times,...r})=>r));
  const reports=rows.providers.map(({module})=>({
    module,selected:Object.fromEntries(programs.map(name=>[name,0])),
    secondMs:Object.fromEntries(programs.map(name=>[name,0])),
    repeatedWinners:0,firstPassMs:0,heldOutMs:0,minimumMs:0
  }));
  for(const {times} of trial.observations){
    assert.equal(times.length,reports.length);
    times.forEach((program,i)=>{
      assert.equal(program.length,programs.length);
      const r=reports[i];
      program.forEach((pair,j)=>{
        assert.equal(pair.length,2);
        for(const v of pair)assert(Number.isFinite(v)&&v>0);
        r.secondMs[programs[j]]+=pair[1];
        r.firstPassMs+=pair[0];
      });
      const choose=pass=>program.reduce((winner,entry,j)=>entry[pass]<program[winner][pass]?j:winner,0);
      const offered=choose(0),best=choose(1);
      r.selected[programs[offered]]++;
      r.heldOutMs+=program[offered][1];
      r.minimumMs+=program[best][1];
      if(program[offered][1]===program[best][1])r.repeatedWinners++;
    });
  }
  return reports;
}

// Same ordered operand graph, different residency history. Prove the
// reader difference by conservation. Extra reads outside the expert view
// cannot be credited to the retained coefficients.
export function continuity(fresh,retained){
  const visits=r=>r.firstVisitBytes+r.withinVisitBytes+r.crossVisitBytes;
  const resident=r=>r.firstResidentBytes+r.withinResidentBytes+r.crossResidentBytes;
  assert(fresh.length);
  const results=fresh.map(r=>{
    assert.equal(r.operands,retained.operands);
    assert.deepEqual(r.usage,retained.usage);
    assert.deepEqual(r.scores,retained.scores);
    for(const key of ['routeMacs','routeCoefficients','transportColumns','transportProducts'])
      assert.equal(r.pins[key],retained.pins[key]);
    assert.equal(visits(r),visits(retained));
    const residentDelta=resident(retained)-resident(r);
    const proofDelta=r.rowProofReads-retained.rowProofReads;
    const otherDelta=r.otherSourceBytes-retained.otherSourceBytes;
    const readerDelta=r.sourceBytes-retained.sourceBytes;
    assert.equal(readerDelta,residentDelta+proofDelta+otherDelta);
    return {residentDelta,proofDelta,otherDelta,readerDelta};
  });
  for(const result of results)assert.deepEqual(result,results[0]);
  return {...results[0],priorDemand:retained.crossVisitBytes,priorRead:retained.crossReadBytes,
    priorVerifiedAgain:retained.crossVerifyBytes,newDemand:retained.firstVisitBytes};
}
