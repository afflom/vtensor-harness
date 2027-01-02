// Offline peak for one directly encoded view per operand. The future
// endpoints are known only after the complete public request. Retain all
// nonexpert claims at their observed sizes, including intra-gather peaks.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {join} from 'node:path';
import {inspect} from './events.mjs';
import {room} from '../../prism/obligations/retention.mjs';
import {lifetime} from '../../prism/obligations/incidence.mjs';
import {identity} from '../../src/prism/intent.mjs';

export function envelope(groups){
  const experts=new Set(),spans=new Map();
  let demand=0,distinct=0;
  for(const [at,g] of groups.entries()){
    if(g.role!=='expert')continue;
    assert.equal(new Set(g.operands).size,g.claims.length);
    for(const [i,id] of g.operands.entries()){
      const previous=spans.get(id);
      if(previous){
        assert.equal(previous.bytes,g.stride);
        previous.end=at;
      }else{
        spans.set(id,{start:at,end:at,bytes:g.stride});
        distinct+=g.stride;
      }
      demand+=g.stride;
      experts.add(g.claims[i]);
    }
  }
  // Include prepared claims even when no subsequent borrow ever occurred.
  for(const g of groups)for(const [op,id,n] of g.trace)if(op==='writer'){
    assert(experts.has(id));
    experts.add(n);
  }
  const fixed=[],sizes=new Map();
  let live=0;
  for(const g of groups){
    let peak=live;
    for(const [op,id,n] of g.trace){
      if(op==='claim'){
        sizes.set(id,n);
        if(!experts.has(id))live+=n;
      }else if(op==='end'&&!experts.has(id))live-=sizes.get(id);
      else if(op==='writer')assert(sizes.get(n)>=sizes.get(id));
      assert(Number.isSafeInteger(live)&&live>=0);
      peak=Math.max(peak,live);
    }
    fixed.push(peak);
  }
  return {spans:[...spans.values()],fixed,distinct,demand};
}

export function peak({spans,fixed},overlap){
  const {charge}=lifetime();
  const difference=new Float64Array(fixed.length+1);
  for(const {start,end,bytes} of spans){
    assert(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>=start&&end<fixed.length);
    const until=overlap?Math.min(end+1,fixed.length-1):end;
    const cost=charge(0,bytes,start,until,start);
    assert(Number.isSafeInteger(bytes)&&bytes>0&&cost===bytes);
    difference[start]+=cost;
    difference[until+1]-=cost;
  }
  let live=0,max=0,index,expert,other;
  for(const [at,n] of fixed.entries()){
    live+=difference[at];
    const occupied=live+n;
    assert(Number.isSafeInteger(occupied)&&n>=0&&live>=0);
    if(occupied>max){max=occupied;index=at;expert=live;other=n;}
  }
  assert.equal(live+difference.at(-1),0);
  return {max,index,expert,other};
}
export function qualify(dir){
  const groups=JSON.parse(gunzipSync(readFileSync(join(dir,'events.json.gz'))));
  const {totals}=inspect(groups);
  const schedule=envelope(groups);
  const {key,resolve}=room();
  const {distinct,demand,spans}=schedule;
  assert.equal(distinct,totals.localUniqueBytes);
  const observed=totals.localBytes-distinct;
  const tight=peak(schedule,false),overlap=peak(schedule,true);
  assert(overlap.max>=tight.max);
  const headroom=resolve(totals.poolPeakBytes,overlap.other,overlap.expert);
  return {key,lifetime:lifetime().key,inputs:identity(schedule),barriers:groups.length,peak:totals.poolPeakBytes,
    demand,distinct,observed,operands:spans.length,tight,overlap,headroom};
}
if(import.meta.main)console.log(JSON.stringify(qualify(process.argv[2]),null,2));
