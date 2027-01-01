// An immutable producer can move into its consumer without duplication
// exactly when the omitted axes have a single joint coordinate. Determine
// that property before multiplying extents, even on small address spaces.
import assert from 'node:assert/strict';
import {support} from './support.mjs';
import {evaluator} from './evaluate.mjs';

export function linear(scope,difference){
  const {reads,carriers,writes}=scope;
  assert.equal(reads.length,1);
  assert.equal(carriers.length,1);
  assert.equal(writes.length,1);
  const [edge]=reads,[carry]=carriers,[write]=writes;
  const domain=[...write,...carry.ordered];
  assert.equal(new Set(domain).size,domain.length);
  const independent=difference(domain,edge.shape);
  assert.deepEqual(independent,edge.sharedOver);
  assert.deepEqual(independent,carry.private);
  assert.deepEqual(difference(domain,independent),edge.shape);
  assert.deepEqual(difference(write,independent),scope.workers);
  assert(independent.length);
  const inputs={},expressions={};
  let root;
  for(const axis of independent){
    const id='extent'+axis,one='linear'+axis;
    inputs[id]='extent';
    expressions[one]=['unit',id];
    if(root===undefined)root=one;
    else{
      expressions['joint'+axis]=['both',root,one];
      root='joint'+axis;
    }
  }
  const program=support({inputs,operators:{
    unit:{args:['extent'],result:'flag',pure:true},
    both:{args:['flag','flag'],result:'flag',pure:true}
  },expressions,roots:[root]});
  const run=evaluator(program,{unit:n=>{
    assert(Number.isSafeInteger(n)&&n>=0);
    return n===1;
  },both:(a,b)=>a&&b});
  return {program,independent,linearAt:(...extents)=>run(...extents)[0]};
}
