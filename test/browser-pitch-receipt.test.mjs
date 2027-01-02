import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate,replay} from '../tools/pitch/verify.mjs';
import {check} from '../tools/qualify-flows.mjs';
const dir='prism/pitch';
const read=key=>JSON.parse(readFileSync(dir+'/'+key+'.json'));
test('the typed host projection and measured decision reproduce the Console graph',async()=>{
  assert.match(await replay(dir),/^blake3:/);
  const graph=read('graph');
  graph.steps.find(s=>s.id==='comparison').requires.pop();
  assert.throws(()=>check(graph,read('equivalence')));
});
test('an invalid view, reused launch or changed demand cannot buy a timing improvement',()=>{
  const evidence=read('evidence');
  assert.deepEqual(validate(evidence),read('selection'));
  for(const alter of [
    p=>p.rows[0].clocks.operandDrains--,
    p=>p.rows[1].stream.text+='!',
    p=>p.rows[2].clocks.transportColumns++,
    p=>p.rows[1].clocks.readyMs=0,
    p=>p.rows[0].stage.views.reverse(),
    p=>p.rows[1]=p.rows[2],
    p=>p.damage.damage.rejected='no response',
    p=>p.withdraw.withdraw.queued='finished',
    p=>p.lifecycle.lifecycle.runs.extend.operands='unbound'
  ]){
    const copy=structuredClone(evidence);
    alter(copy);
    assert.throws(()=>validate(copy));
  }
});
