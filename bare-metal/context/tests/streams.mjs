// Exercise lowering independently of any model digest or Console response.
import assert from 'node:assert/strict';
import {streams} from '../system/streams.mjs';

export function checkStreams(model,arithmetic,kappa,outputs){
  function change(edit){
    const copy=structuredClone(model);
    edit(copy.streams,copy);
    return streams(copy,arithmetic,kappa);
  }
  for(const [key,value] of Object.entries(change(()=>{})))assert.equal(value,outputs[key]);
  const rejected=[
    [s=>s.reduce.order='relaxed',/ascending/],
    [s=>s.reduce.ownership='shared',/exclusive/],
    [s=>s.reduce.codec='binary16.trunc',/unsupported stream encoding/],
    [s=>s.reduce.projection.fill('query'),/incomplete layout/],
    [s=>s.reduce.partition[1].reverse(),/unproven partition/],
    [s=>s.reduce.inputs[1][2]='head',/incompatible stream ABI/],
    [s=>s.reduce.state[1][2]='ghost',/unbound stream value/],
    [s=>s.reduce.state.push(['hidden','zero','hidden']),/unobserved stream recurrence/],
    [s=>s.reduce.state[1][2]='dot',/incompatible state change/],
    [s=>s.reduce.bindings.push(['dot','zero']),/duplicate stream binding/],
    [s=>s.reduce.bindings[0][1][3]='zero',/invalid stream arguments/],
    [s=>s.reduce.bindings[1][1][1]=['narrow','factor'],/invalid conversion/],
    [s=>s.reduce.bindings[2][1][2]='zero64',/incompatible alternatives/],
    [s=>s.reduce.transition=['law.product','one','one'],/missing row effect/],
    [s=>s.reduce.transition[0]='map.unlinked',/unresolved stream operation/],
    [s=>s.reduce.finish[2]='value',/unbound stream value/],
    [s=>s.reduce.finish[0]='map.attention',/invalid stream arguments/],
    [s=>s.rank.value[1]='future',/unavailable stream domain/],
    [s=>s.rank.value[4][2][4][3]=['at','key','heads'],/wrong index domain/],
    [s=>s.rank.value[4][2][4][3]=['at','key','unknown'],/free stream index/],
    [s=>s.rank.value[4][2][4][0]='score.untyped',/unresolved stream operation/],
    [s=>s.rank.value[4][2][3]='zero64',/invalid stream arguments/],
    [s=>s.selection.predicate[1][2]='budget',/unguarded divisor/],
    [s=>s.selection.predicate[1][1]='position',/invalid completed-group observation/],
    [s=>s.selection.predicate[2]='budget',/incompatible capacity domain/],
    [(_,x)=>delete x.score.head,/unbound index law/],
    [(_,x)=>x.ordered.transition='attention',/unresolved stream operation/]
  ];
  for(const [mutate,error] of rejected)assert.throws(()=>change(mutate),error,String(mutate));
  // Alpha-renaming a nested accumulator preserves code. A modified
  // layout or a change in a live argument must change its consumer.
  const alias=change(s=>{
    const body=s.rank.value[4][2];
    body[2]=body[4][1]='partial';
  });
  assert.equal(alias.pull,outputs.pull);
  const moved=change(s=>s.reduce.projection.reverse());
  assert.notEqual(moved.stream,outputs.stream);
  assert.equal(moved.pull,outputs.pull);
  const other=change(s=>s.reduce.bindings[6][1][2]='zero');
  assert.notEqual(other.stream,outputs.stream);
  console.log('Verified ordered stream dependence and refused',rejected.length,'invalid substitutions');
}
