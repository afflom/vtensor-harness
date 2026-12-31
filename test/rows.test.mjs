import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compare,verify} from '../tools/rows/verify.mjs';
import prior from '../prism/rows/control.json' with {type:'json'};
import measured from '../prism/rows/joined.json' with {type:'json'};
import release from '../prism/rows/result.json' with {type:'json'};

test('two live sampling decisions consume one prompt and still match independent numerical controls',()=>{
  const {avoided,positions}=compare(prior,measured,release.build);
  assert(positions>0);
  assert.equal(avoided,prior.joined.reduce((n,r)=>n+r.fresh,0)-positions);
  for(const edit of [
    s=>s.parallel++,s=>s.joined.reverse(),s=>s.weights+='!',
    s=>s.joined[1].visible=s.joined[0].visible,
    s=>s.joined[0].score=s.joined[1].score,
    s=>s.joined[1].input+='!',s=>s.joined[0].sampler+='!',
    s=>s.joined[1].cached--,s=>s.independent[0].cached++,
    s=>s.joined.forEach(r=>{r.fresh+=r.cached;r.cached=0;}),
    s=>s.elapsedMs=Infinity
  ]){
    const sample=structuredClone(measured);
    edit(sample);
    assert.throws(()=>compare(prior,sample,release.build));
  }
});
test('the row receipt binds numerical evidence, the Linux lowering and the inherited physical lifetime checks',async()=>{
  assert(await verify('prism/rows'));
});
