import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {closed,lower} from '../native/join/lower.mjs';
import {verify,verifyCode,validate} from '../tools/join/verify.mjs';
import release from '../prism/lanes/numerical.json' with {type:'json'};
import evidence from '../prism/join/observations.json' with {type:'json'};

test('the same frontier admits only the sealed row sources and the matching preceding laws',()=>{
  const {groups}=evidence.browser.contract;
  const source=readFileSync('tools/browser-ranks.rs','utf8');
  assert.throws(()=>lower('browser',source,groups,release.linux));
  assert.throws(()=>lower('browser',source.replace('w.ranks[g]','w.ranks[0]'),groups,release.browser));
  assert.throws(()=>lower('browser',source,0,release.browser));
  const {output}=lower('browser',source,groups,release.browser);
  const publish=output.indexOf('p.write('),bind=output.indexOf('let w = &*p;');
  const consume=output.indexOf('for (sum, &x)');
  assert(publish>=0&&publish<bind&&bind<consume);
  assert(output.lastIndexOf('i8x16_swizzle')<consume);
  assert(output.indexOf('i32x4_dot_i16x8')>consume);
  assert(output.indexOf('grid.normalize')>output.lastIndexOf('i32x4_dot_i16x8'));
});

test('a private activation or accumulator cannot supply a common coefficient',()=>{
  const roots=['w','g','a','x','total'];
  assert.deepEqual(closed('w.ranks[g]',['w','g'],roots),['w','g']);
  for(const input of roots.slice(2))assert.throws(()=>closed('w.ranks[g] + '+input,['w','g'],roots));
});

test('the packaged rank producer must be outside the private loop',()=>{
  const code=structuredClone(evidence.code);
  const row=code.browser.at(-1);
  row.producer=row.consumer;
  assert.throws(()=>verifyCode(code,evidence.browser.contract.groups,evidence.build.provider));
});

test('changed scores, missing restart state and changed comparison order fail separately',()=>{
  for(const change of [s=>s.pairs[0].scores.pop(),s=>s.restart.reopened.cached--,
    s=>s.session.runs.prefill.costs.rankHits=0,s=>s.candidate.reverse(),s=>s.browser.dependencies.pop()]){
    const record=structuredClone(evidence);
    change(record);
    assert.throws(()=>validate(record));
  }
});
test('Console binds measurements to the release and generated row programs',()=>{
  assert.match(verify('prism/join'),/^blake3:/);
});
