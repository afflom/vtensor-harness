import assert from 'node:assert/strict';
import test from 'node:test';
import {price,verify} from '../tools/quotient/price.mjs';
import team from '../prism/quotient/team.json' with {type:'json'};
import trials from '../prism/quotient/trials.json' with {type:'json'};
import expected from '../prism/quotient/price.json' with {type:'json'};
test('mirrored execution prices the shared contraction with no embedded reference',()=>{
  assert.deepEqual(price(team,trials),expected);
  assert.throws(()=>price(team,trials.toReversed().map(()=>trials[0])));
  const copy=structuredClone(trials);
  copy[1]=copy[2];
  assert.throws(()=>price(team,copy));
  for(const patch of [{support:{}},{scores:[]},{pins:{...trials[0].pins,routeMacs:0}},{workers:0}]){
    assert.throws(()=>price(team,[{...trials[0],...patch},...trials.slice(1)]));
  }
  assert.throws(()=>price({...team,proof:team.target[0]},trials));
  assert(verify('prism/quotient'));
});
