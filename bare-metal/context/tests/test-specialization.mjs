// Evaluate withdrawal and reinstatement on the actual proof program.
// The oracle walks original incidence, independently of the shared gates.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {proofProgram} from '../../../prism/obligations/resolution.mjs';
const {rows,keys,plan}=JSON.parse(readFileSync(process.argv[2]));
const run=proofProgram(rows);
const known=new Map(rows.filter(r=>r.seed).map(({claim,seed})=>[claim,seed]));
const baseline=run(known);
assert.deepEqual(baseline.plan,plan);
const unchanged=run(known);
assert.equal(unchanged.evaluated,0);
const trials=[];
for(const claim of known.keys()){
  const revised=new Map(known);revised.delete(claim);
  const {plan:p,evaluated}=run(revised);
  const expected=new Set([rows.findIndex(r=>r.claim===claim)]);
  for(const i of plan.order)if(rows[i].deps?.some(j=>expected.has(j)))expected.add(i);
  const changed=p.terms.flatMap((t,i)=>t===plan.terms[i]?[]:[i]);
  assert.deepEqual(new Set(changed),expected);
  assert.equal(evaluated,expected.size);
  const replay=run(known);
  assert.equal(replay.evaluated,evaluated);
  assert.deepEqual(replay.plan,plan);
  const missing=new Set([...plan.residual,...expected]);
  assert.deepEqual(new Set(p.residual),missing);
  trials.push({input:keys[changed.find(i=>rows[i].claim===claim)],evaluated,open:p.residual.length});
}

console.log(JSON.stringify({initial:baseline.evaluated,unchanged:unchanged.evaluated,open:plan.residual.length,trials}));
