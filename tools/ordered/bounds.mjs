import assert from 'node:assert/strict';
import {join} from 'node:path';
import {read,resolve} from '../incidence/compile.mjs';
import {replay} from '../incidence/verify.mjs';
import {liveSupport} from '../../prism/obligations/live-support.mjs';
import {graph,sources} from '../headers/verify.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';

export function bounds(dir){
  const trace=read(dir,'trace'),{rows,counts}=trace;
  const {results,records}=resolve(trace,read(dir,'map'),read(dir,'stream'));
  assert.deepEqual(results,read(dir,'results'));
  function scope(join){
    const groups=[];
    let previous;
    for(const row of rows){
      const head=records[row[0][0]];
      if(!previous||!join(previous,head))groups.push([]);
      for(const [id] of row)groups.at(-1).push(id);
      previous=head;
    }
    const live=liveSupport(groups,id=>records[id].stride);
    assert.equal(live.distinct,counts.proofJobs);
    assert.equal(live.distinctBytes,counts.localUniqueBytes);
    return {...live,capacityMinusPeak:counts.poolCapacityBytes-live.peak};
  }
  const gather=scope(()=>false);
  const projection=scope((a,b)=>a.family===b.family&&a.index===b.index);
  const family=scope((a,b)=>a.family===b.family&&a.index<=b.index);
  assert.equal(gather.groups,results.groups);
  assert.equal(family.groups,results.families);
  assert(gather.peak<=projection.peak&&projection.peak<=family.peak);
  return {capacity:counts.poolCapacityBytes,expertBytes:counts.localBytes,
    repeatedBytes:counts.localBytes-counts.localUniqueBytes,gather,projection,family};
}

export async function verifyBounds(dir,action){
  const parent=replay('prism/incidence');
  const report=bounds('prism/incidence');
  const code=sources(['tools/ordered/bounds.mjs','prism/obligations/live-support.mjs',
    'prism/obligations/incidence.mjs','tools/incidence/compile.mjs','test/browser-live-support.test.mjs']);
  const plan=graph([
    ['scope',[],{parent,code}],
    ['gather',['scope'],report.gather],
    ['projection',['scope'],report.projection],
    ['family',['scope'],report.family],
    ['capacity',['gather','projection','family'],report]
  ]);
  if(action==='issue'){
    writeRecord(join(dir,'bounds-receipt.json'),await issue(plan));
    writeRecord(join(dir,'bounds.json'),report);
  }
  assert.deepEqual(read(dir,'bounds'),report);
  return check(plan,read(dir,'bounds-receipt'));
}
if(import.meta.main)console.log(await verifyBounds(...process.argv.slice(2)));
