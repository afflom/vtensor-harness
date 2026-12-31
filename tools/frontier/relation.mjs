import assert from 'node:assert/strict';
import {inventory} from '../demand/mappings.mjs';
import parent from '../../prism/concurrent-products.json' with {type:'json'};
import sample from '../../prism/route-sample.json' with {type:'json'};
import report from '../../prism/representation-comparison.json' with {type:'json'};
import product from '../../prism/qwen.json' with {type:'json'};

// Address order is the order of first occurrence in the disclosed routes.
// Resolve the same relation without requiring a local checkpoint.
export function relation(){
  assert.equal(product.root,parent.weights);
  assert.equal(sample.weights,parent.weights);
  const {extents}=inventory();
  const sources=new Map(extents.map(e=>[e.id,e]));
  const views=new Map();
  const routes=parent.routes.map(offset=>{
    const from=sample.groups.length-report.routed.tensors*offset;
    assert(from>=0);
    const n=parent.observation.requests/parent.routes.length/product.geometry.expert_used_count;
    assert(Number.isSafeInteger(n));
    return sample.groups.slice(from,from+n).flatMap(group=>group.map(id=>{
      if(!views.has(id))views.set(id,views.size);
      return views.get(id);
    }));
  });
  assert.equal(views.size,parent.coordinates.length);
  const operands=[...views.keys()].map(id=>sources.get(id));
  assert(operands.every(e=>e.end-e.from===operands[0].end-operands[0].from));
  return {routes,operands};
}
