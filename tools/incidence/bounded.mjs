import {prepare} from './compile.mjs';
import {partition} from '../../prism/obligations/partition.mjs';
import {admission} from './acquisition.mjs';
import assert from 'node:assert/strict';

export function bounded(graph,counts){
  const available=counts.poolCapacityBytes-counts.poolPeakBytes;
  let requests=0;
  const families=graph.families.flatMap(({leaves})=>{
    const result=partition(leaves,graph.results.limit,available);
    requests+=result.requests;
    return result.groups.map(leaves=>({leaves}));
  });
  const plan=prepare({...graph,families},{poolCapacityBytes:available},true);
  const evidence=admission(plan);
  assert.equal(requests,evidence.reads);
  assert(evidence.prepared<=available);
  return plan;
}
