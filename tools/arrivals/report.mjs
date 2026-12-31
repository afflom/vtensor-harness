import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dictionary} from '../../native/continuous/model.mjs';
import {coincidence} from '../../src/prism/coincidence.mjs';
import {checkTeams} from '../workspace/admission.mjs';
import parent from '../../prism/rows/result.json' with {type:'json'};
import chain from '../../prism/chain/trials.json' with {type:'json'};
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';

const catalog=new Map();
for(const item of dictionary.entries()){
  for(let i=0;i<item.units;i++){
    const digest=item.leaf(i).split(':')[1];
    if(catalog.has(digest))assert.equal(item.stride,catalog.get(digest));
    catalog.set(digest,item.stride);
  }
}
const count=n=>Number.isSafeInteger(n)&&n>=0;
const modeKey=new Map([['publish','prepared'],['resident','hits'],['direct','direct'],['indexed','indexed']]);
export function decode(row,lane,origin){
  const demands=[];
  const actual={projections:0,references:0,prepared:0,hits:0,direct:0,indexed:0,workerPasses:0,
    quoteBytes:0,borrowedSourceBytes:0,encodedBytes:0};
  for(const [low,high,ready,issue,joined,bytes,blocks,height,groups] of row.windows){
    const base=Number(BigInt(low)-origin),error=Number(BigInt(high)-BigInt(low));
    assert([base,error,ready,issue,joined,base+error+joined].every(count));
    assert(ready<=issue&&issue<=joined&&groups.length);
    const stride=bytes*blocks*height;
    assert([bytes,blocks,height,stride].every(x=>count(x)&&x>0));
    actual.projections++;
    let previous=ready,work=false;
    for(const [id,width,disclosed,mode,calibrated,first,last] of groups){
      assert(Array.isArray(id)&&id.every(x=>count(x)&&x<=255));
      const digest=Buffer.from(id).toString('hex');
      assert.equal(catalog.get(digest),stride);
      assert(count(width)&&width>0&&count(disclosed)&&disclosed>=previous&&disclosed<=issue);
      previous=disclosed;
      assert(modeKey.has(mode)&&typeof calibrated==='boolean');
      actual.references++;
      actual[modeKey.get(mode)]++;
      if(calibrated){
        assert(mode!=='resident'&&first===joined&&last===0);
        actual.quoteBytes+=stride;
      }else{
        assert(count(first)&&count(last)&&issue<=first&&first<=last&&last<=joined);
        actual[mode==='resident'?'borrowedSourceBytes':'encodedBytes']+=stride;
        work=true;
      }
      demands.push({lane,key:[digest,bytes,blocks,height].join('/'),mode,width,calibrated,error,
        ready:base+ready,issue:base+issue,first:base+first,last:base+last,joined:base+joined});
    }
    actual.workerPasses+=Number(work);
  }
  for(const [field,value] of Object.entries(actual)){
    const total=row.projections.reduce((n,{counts,volume})=>n+(counts[field]??volume[field]),0);
    assert.equal(value,total,field);
  }
  assert(demands.length>0);
  // Bounds relative to this phase only. Do not publish boot-relative times.
  actual.firstReadyUpperNs=demands[0].ready+demands[0].error;
  actual.lastJoinLowerNs=demands.at(-1).joined;
  actual.maxClockErrorNs=demands.reduce((n,e)=>Math.max(n,e.error),0);
  return {demands,actual};
}

// A completed publication is evidence that coefficients were produced.
// It does not prove continued residency, accessible backing or authorization.
// Count each subsequent dependency only once even with multiple producers.
export function earlierPublications(events){
  const prepared=new Map(),visits={resident:0,publish:0,indexed:0,direct:0};
  for(const e of events){
    if(e.mode!=='publish')continue;
    let ends=prepared.get(e.key);
    if(!ends)prepared.set(e.key,ends=new Map());
    const limit=e.joined+e.error;
    if(!ends.has(e.lane)||ends.get(e.lane)>limit)ends.set(e.lane,limit);
  }
  for(const e of events){
    const sources=prepared.get(e.key);
    if(!sources)continue;
    for(const [owner,latest] of sources){
      if(owner===e.lane||latest>e.ready)continue;
      visits[e.mode]++;
      break;
    }
  }
  return visits;
}

export function report(trial){
  checkTeams(trial);
  const {fixture,order,weights,modelKappa,overlap}=trial;
  assert.equal(weights,parent.build.weights);
  assert(['adjacent','released'].includes(fixture));
  assert.deepEqual([...order].sort(),['isolated','overlap']);
  assert.equal(new Set(overlap.map(row=>row.owner)).size,overlap.length);
  assert.equal(overlap.length,parent.reference.length);
  if(fixture==='released')assert.deepEqual(overlap.map(r=>[r.input,r.output]),parent.reference);
  else assert.deepEqual(overlap.map(r=>r.scores),chain.coding[0].rows.filter(x=>x.name!=='descendant').map(r=>r.scores));
  const result={fixture,order,weights,modelKappa};
  for(const phase of order){
    const rows=trial[phase];
    const origin=rows.map(r=>BigInt(r.windows[0][0])).reduce((a,b)=>a<b?a:b);
    const decoded=rows.map((r,lane)=>decode(r,lane,origin));
    const events=decoded.flatMap(r=>r.demands);
    const summary=coincidence(events);
    if(phase==='isolated')assert.equal(summary.beforeFirst.possible,0);
    result[phase]={summary,priorConsumerPublication:earlierPublications(events),readers:decoded.map(({actual},i)=>({
      ...actual,input:rows[i].input,output:rows[i].output,scores:rows[i].scores,
      positions:rows[i].timings.prompt_n,graphs:rows[i].graphs,elapsedMs:rows[i].elapsedMs
    }))};
  }
  return result;
}
if(import.meta.main){
  const bytes=readFileSync(process.argv[2]);
  console.log(JSON.stringify({...report(JSON.parse(bytes)),trace:kappa(bytes)},null,2));
}
