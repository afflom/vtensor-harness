// A release that depended on a displacement in a different execution
// cannot discharge this plan's storage obligation. Retain that claim until
// proven otherwise. Independent consumer completions are preserved.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {dictionary} from '../incidence/compile.mjs';
import {capacity} from './capacity.mjs';

export function retained(events){
  const evicted=new Set();
  const alternative=events.map(row=>({...row,trace:row.trace.filter(([op,id])=>{
    if(op==='retire')evicted.add(id);
    return op!=='end'||!evicted.has(id);
  })}));
  return capacity(alternative);
}

// The reference sequence was observed at the successful confirmation
// boundary. Compare physical incidence independently of the loaded worker.
export function boundary(events,evidence){
  const {records}=dictionary();
  const rows=events.filter(g=>g.role==='expert');
  const order=rows.map(g=>[g.stride,g.operands.map(k=>records[k-1].key)]);
  const {groups,first,total,row}=evidence;
  assert(Number.isSafeInteger(groups)&&groups>0&&groups<=order.length);
  assert.equal(identity(order),evidence.order);
  assert.equal(identity(order.slice(0,groups)),evidence.prefix);
  function validate(n,stats){
    const seen=new Set();
    let unique=0,bytes=0,count=0;
    for(const [size,operands] of order.slice(0,n))for(const key of operands){
      count++;bytes+=size;
      if(!seen.has(key)){seen.add(key);unique+=size;}
    }
    for(const v of Object.values(stats))assert(Number.isSafeInteger(v)&&v>=0);
    for(const k of ['firstVisitBytes','firstReadBytes','firstVerifyBytes','localUniqueBytes'])
      assert.equal(stats[k],unique,k);
    assert.equal(stats.firstVisitCount,seen.size);
    assert.equal(stats.withinVisitCount,count-seen.size);
    assert.equal(stats.withinVisitBytes,bytes-unique);
    assert.equal(stats.withinReadBytes+stats.withinResidentBytes,stats.withinVisitBytes);
    assert.equal(stats.withinVerifyBytes,0);
    assert.equal(stats.localBytes,unique+stats.withinReadBytes);
    if(row.arm==='candidate')assert.equal(stats.withinReadBytes,0);
    return {visits:count,demand:bytes,distinct:unique,repeated:stats.withinReadBytes,
      resident:stats.withinResidentBytes,reader:stats.localBytes};
  }
  const start=validate(groups,first),end=validate(order.length,total);
  for(const k of ['localBytes','localUniqueBytes','transportColumns','routeMacs','transportProducts','proofJobs'])
    assert.equal(total[k],row.counters[k],k);
  assert.equal(end.reader,row.counters.localBytes);
  const rest={};
  for(const [k,v] of Object.entries(end)){
    rest[k]=v-start[k];
    assert(rest[k]>=0);
  }
  return {groups,order:evidence.order,first:start,after:rest};
}
