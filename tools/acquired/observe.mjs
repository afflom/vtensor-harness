import assert from 'node:assert/strict';
import {account as tileAccount,verifySample} from '../prices/observe.mjs';
import {lower as publication} from '../prices/lower.mjs';
import {lower} from './lower.mjs';
import dispatch from '../../prism/dispatch/binding.json' with {type:'json'};
import reference from '../../prism/strip/rows.json' with {type:'json'};
import {quotes} from '../strip/account.mjs';
import {extent} from '../strip/grant.mjs';

const shared=publication().proof;
const {names,plan:{programs}}=lower().proof;
export function account(p){
  assert.deepEqual(Object.keys(p).sort(),names.toSorted());
  for(const n of Object.values(p))assert(Number.isSafeInteger(n)&&n>=0);
  const core=Object.fromEntries(shared.names.map(key=>[key,p[key]]));
  const work=tileAccount(core);
  let timedUs=0,starts=0;
  for(const op of programs){
    const first=p[op+'Starts'];
    assert(first<=p.bindings&&first<=p[op]);
    assert.equal(first===0,p[op]===0);
    starts+=first;
    timedUs+=p[op+'AdmissionUs'];
  }
  // Differences of readings on one claimant clock are nested within
  // admission. Independent rounding of each interval costs at most 1/2 us.
  assert(timedUs<=p.admissionMicros+p.publishes*(programs.length+1)/2);
  return {...work,starts,timedUs,untriedPairs:programs.length*p.bindings-starts};
}
export function history(sample){
  verifySample(sample);
  let last=Object.fromEntries(names.map(k=>[k,0]));
  const timeline={};
  for(const [name,run] of Object.entries(sample.runs)){
    const p=run.pricing;
    const cumulative=account(p);
    const difference=Object.fromEntries(names.map(k=>[k,p[k]-last[k]]));
    for(const count of Object.values(difference))assert(count>=0);
    if(!run.pins.transportProducts)assert(Object.values(difference).every(n=>n===0));
    for(const op of programs){
      assert(difference[op+'Starts']<=difference[op]);
      if(!difference.publishes)assert.equal(difference[op+'AdmissionUs'],0);
    }
    timeline[name]={cumulative,difference};
    last=p;
  }
  return timeline;
}

// The reverse pass uses disjoint weights. It may falsify the first
// decision, but cannot supply a price to that earlier request.
export function adjacent(trial,control,candidate){
  const {rows:pitch,columns:width}=dispatch.input;
  const providers=[control,candidate].map(module=>({module}));
  const shapes=reference.observations.filter(o=>o.columns===1);
  const observations=shapes.flatMap(({suffix,width:n,rows,leaf})=>
    Array.from({length:width},(_,j)=>({suffix,width:n,rows,leaf,pitch,columns:j+1})));
  assert.equal(trial.observations.length,observations.length);
  for(const p of trial.providers)assert.equal(p.grantBytes,extent);
  trial.observations.forEach(({digest},i)=>{
    assert(Array.isArray(digest));
    assert.equal(digest.length,2);
    for(const hash of digest)assert.match(hash,/^[a-f0-9]{64}$/);
    observations[i].digest=digest;
  });
  const reports=quotes({providers,observations},trial,programs);
  return reports.map(r=>({...r,changed:observations.length-r.repeatedWinners,
    priceGapMs:r.heldOutMs-r.minimumMs}));
}
