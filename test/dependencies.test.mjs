import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compare,verify} from '../tools/dependencies/verify.mjs';
import prior from '../prism/dependencies/before.json' with {type:'json'};
import measured from '../prism/dependencies/after.json' with {type:'json'};
import release from '../prism/dependencies/result.json' with {type:'json'};
import branches from '../prism/dependencies/branches.json' with {type:'json'};

test('each admitted branch consumes one verified predecessor and matches its own isolated control',()=>{
  const {avoided}=compare(prior,measured,branches,release.build);
  assert.equal(avoided,measured.root.fresh*measured.joined.length);
  for(const edit of [
    s=>s.parallel++,s=>s.waiting--,s=>s.admitted--,s=>s.joined.reverse(),
    s=>s.joined[1].visible=s.joined[0].visible,
    s=>s.joined[0].score=s.joined[1].score,
    s=>s.joined[1].input+='!',s=>s.root.score+='!',
    s=>s.joined[0].cached--,s=>s.root.fresh++,
    s=>s.joined.forEach(r=>{r.fresh+=r.cached;r.cached=0;}),
    s=>s.elapsedMs=Infinity,s=>s.modelKappa+='!',s=>s.weights+='!'
  ]){
    const sample=structuredClone(measured);
    edit(sample);
    assert.throws(()=>compare(prior,sample,branches,release.build));
  }
});
test('Prism binds the active dependency, lifecycle, numerical and release evidence',async()=>{
  assert(await verify('prism/dependencies'));
});
