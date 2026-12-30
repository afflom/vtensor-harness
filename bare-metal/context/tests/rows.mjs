import assert from 'node:assert/strict';
import {schedule} from '../system/traversal.mjs';
import {contractions,consumers,linkRows} from '../system/rows.mjs';

export function checkRows(spec,resolved,compiled) {
  const {units,files,uses,tags}=compiled;
  const lower=d=>contractions(d,resolved,units,compiled.integer.outputs);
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

import {readiness,parameterPlan} from '../system/rows.mjs';
export function checkReadiness(spec,resolved,compiled) {
  const lower=s=>readiness(s,resolved.plans,resolved.relations);
  assert.deepEqual(lower(spec),compiled.needs);
  for(const edit of [
    s=>s.demands.lookup=[],
    s=>s.demands.dot=[],
    s=>s.demands.conv=['activation'],
    s=>s.demands.unused=[],
    s=>s.constraints.selected='binding',
    s=>s.constraints.conditional='binding',
    s=>s.atActivation.pop(),
    s=>s.view.value='binary16',
    s=>s.view.access='mutable',
    s=>s.view.lifetime='request',
    s=>s.view.coverage='prefix',
    s=>s.settle='onRequest'
  ]) {
    const changed=structuredClone(spec);
    edit(changed);
    assert.throws(()=>lower(changed),String(edit));
  }
  const tag=[...compiled.units].find(([,unit])=>unit.nativeFloat)[0];
  const cast=[...compiled.units].find(([,u])=>u.scalar&&!u.nativeFloat&&u.lanes===1)[0];
  const width=compiled.units.get(cast).unit;
  const requirements=[[],['guard'],['index'],['selection','activation'],['activation'],[]];
  const needs=new Map(requirements.map((d,i)=>['x'+i,[new Set(d)]]));
  const one=(at)=>[at,4,tag,1,1,1,0];
  const inputs=[one(12),one(4),one(16),one(20),one(24),[0,width,cast,1,1,1,0],one(28)];
  const bind=(slots,ops=inputs)=>parameterPlan(needs,[...needs.keys()],slots,ops,compiled.units);
  // The second consumer aliases a guarded input with an unconditional
  // demand. A shared operand receives only one slot, even across layers.
  const rows=[[1,2,3,4,5,6],[2,0,0,0,0,6]];
  const expected={indices:[2,1,null,null,null,0,null],activation:[5,1,0],views:[false,true,true]};
  assert.deepEqual(bind(rows),expected);
  assert.deepEqual(bind(rows.toReversed()),expected);
  assert.deepEqual(bind([rows[0]]),{indices:[1,2,null,null,null,0,null],
    activation:[5,0],views:[false,true]});
  assert.equal(bind(rows,[one(13),...inputs.slice(1)]).views.at(-1),false);
  for(const patch of [{1:3},{2:null},{3:2},{4:0},{5:2},{6:1}]) {
    const operands=structuredClone(inputs);
    Object.assign(operands[0],patch);
    assert.throws(()=>bind(rows,operands));
  }
  console.log('Checked activation closure, aliasing, guards and borrowed representations');
}
