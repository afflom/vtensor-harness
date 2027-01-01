// Compare observations only when the measured demand isolates a single
// relation. A mixed workload cannot identify its individual edge prices.
import assert from 'node:assert/strict';
import {compare} from './compare.mjs';
import {decision,evaluate} from './promote.mjs';
import candidate from '../../prism/joins/reserved/lifecycle.json' with {type:'json'};
import generation from '../../prism/joins/reserved/pairs.json' with {type:'json'};
import prefill from '../../prism/joins/reserved/prefill.json' with {type:'json'};
import selection from '../../prism/joins/reserved/selection.json' with {type:'json'};

export function relations(){
  assert.deepEqual(evaluate(candidate,generation,prefill),selection);
  const choices={};
  for(const [key,rows] of Object.entries({trial:generation,prefill})){
    const sample=compare(rows,candidate,true,key);
    const edges=new Set();
    for(const {pins:p,worker} of rows){
      if(worker.workerSha256!==candidate.worker.workerSha256)continue;
      assert.equal(p.withdrawnBytes,0);
      if(p.siblingJoinedBytes)edges.add('sibling');
      if(p.joinedBytes>p.siblingJoinedBytes)edges.add('suffix');
    }
    assert.equal(edges.size,1,'Unresolved mixed route');
    const [edge]=edges;
    assert(!Object.hasOwn(choices,edge));
    choices[edge]=decision({[edge]:sample}).promote;
  }
  assert.deepEqual(Object.keys(choices).sort(),['sibling','suffix']);
  return choices;
}
