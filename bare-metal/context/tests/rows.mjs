import assert from 'node:assert/strict';
import {schedule} from '../system/traversal.mjs';
import {contractions,consumers,linkRows} from '../system/rows.mjs';

export function checkRows(spec,resolved,compiled) {
  const {units,files,uses,tags}=compiled;
  const lower=d=>contractions(d,resolved,units);
  const actual=lower(spec);
  for(const key of ['rows','kinds','joins'])assert.equal(actual[key],files[key]);
  const equations=Object.keys(spec.equations);
  assert.equal(actual.rows.match(/impl Reduction for /g).length,equations.length);
  assert.equal(actual.rows.match(/pub type K/g).length,tags.size);
  assert.deepEqual(consumers(resolved.plans),uses);
  const renamed=JSON.parse(JSON.stringify(spec).replaceAll('"row"','"i"')
    .replaceAll('"activation"','"x"').replaceAll('"unit"','"j"'));
  // Activation is also a numerical input. Only rename traversal coordinates.
  renamed.equations=spec.equations;
  assert.deepEqual(lower(renamed),actual);
  const aliases=structuredClone(spec);
  const f=aliases.flow;
  f.producers.a=f.producers.basis;
  delete f.producers.basis;
  f.producers.next[1]='a';
  assert.deepEqual(lower(aliases),actual);
  assert.deepEqual(schedule(spec).body,[{op:'prepare',depth:1},{op:'advance',depth:2}]);
  assert.deepEqual(schedule(spec).after,[{op:'fold',depth:1},{op:'finish',depth:1}]);
  for(const op of Object.keys(spec.flow.implementations)) {
    const subset=structuredClone(spec);
    delete subset.flow.implementations[op];
    const source=lower(subset).rows;
    assert.ok(actual.rows.includes('C::'+op+'('));
    assert.ok(!source.includes('C::'+op+'('));
    assert.ok(source.includes('basis.apply('));
  }
  const id=equations.find(k=>spec.equations[k].state.total?.precision==='f64');
  for(const edit of [
    d=>d.traversal.ordered=d.traversal.outer,
    d=>d.coefficient.push('activation'),
    d=>d.input.reverse(),
    d=>d.accumulator.pop(),
    d=>d.traversal.write.reverse(),
    d=>d.settlement='afterFirstUnit',
    d=>d.flow.ownership.previous='borrow',
    d=>d.flow.ownership.result='publishEach',
    d=>d.flow.producers.next[2]='initial',
    d=>d.flow.producers.next[1]='next',
    d=>d.flow.producers.next[3]='coefficient',
    d=>d.flow.producers.reduced[1]='activation',
    d=>d.flow.producers.reduced[2]='previous',
    d=>d.flow.producers.basis[0]='guess',
    d=>d.flow.implementations.paired.reverse(),
    d=>d.flow.implementations.unverified=['advance','prepare'],
    d=>d.flow.producers.extra=['finish','reduced'],
    d=>d.flow.producers.initial=['prepare','coefficient'],
    d=>d.flow.observation='next',
    d=>d.flow.observation='absent',
    d=>delete d.equations[id],
    d=>d.equations[id].state.total.initial='lastOutput',
    d=>d.equations[id].state.total.precision='f32',
    d=>d.equations[id].state.total.domain='residues',
    d=>d.equations[id].transition.output='total',
    d=>d.equations.orphan=d.equations[id]
  ]) {
    const altered=structuredClone(spec);
    edit(altered);
    assert.throws(()=>lower(altered),String(edit));
  }
  const methods=[...tags];
  const dense=methods.find(k=>units.get(k).scalar);
  const packed=methods.find(k=>!units.get(k).scalar);
  const table=[...units.keys()].find(k=>!tags.has(k));
  const bind=(mode,tag,count=1,pitch=0,index=1)=>linkRows(new Map([['role',new Set([mode])]]),
    ['role'],[[index]],[[0,1,tag,1,1,count,pitch]],units,tags)[0];
  assert.equal(bind('dense',dense),'Some(Program::U'+dense+')');
  assert.equal(bind('scalar',dense),'None');
  assert.equal(bind('selected',packed,2,1),'Some(Program::U'+packed+')');
  assert.throws(()=>bind('selected',packed),/indexed operand/);
  assert.throws(()=>bind('dense',table),/missing contraction/);
  assert.throws(()=>bind('scalar',packed),/missing scalar/);
  assert.throws(()=>bind('dense',packed,2,1),/non-scalar operand/);
  assert.throws(()=>bind('dense',dense,1,0,2),/slot/);
  const other=JSON.parse(JSON.stringify(resolved.plans));
  const p=Object.values(other).find(p=>p.ports.length);
  p.plan.find(n=>n.key===p.ports[0].uses[0].key).meaning=JSON.stringify({primitive:'unknown'});
  assert.throws(()=>consumers(other),/unresolved operand/);
  console.log('Verified',tags.size,'projection bindings and',equations.length,'ordered reductions');
}
