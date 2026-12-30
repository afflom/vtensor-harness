// Check executable closure separately from the Console facet witness.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {transport} from '../system/transport.mjs';
const read=f=>JSON.parse(readFileSync(f));
const model=read('system/board.json').admission.prismModel.facets.desiredState.execution.transport;
const linked=transport(model);
let refused=0;
function reject(edit){
  const altered=structuredClone(model);
  edit(altered);
  assert.throws(()=>transport(altered),assert.AssertionError);
  refused++;
}
for(const [scope,{facts}] of Object.entries(model.transactions)){
  const edit=change=>reject(t=>change(t.transactions[scope]));
  edit(s=>s.owner='borrowedByAnotherActor');
  edit(s=>s.result='unknown');
  edit(s=>s.facts.unresolved=[]);
  for(const [key,deps] of Object.entries(facts)){
    edit(s=>delete s.facts[key]);
    edit(s=>s.facts[key].push(key));
    edit(s=>s.facts[key].push('missing'));
    for(const dep of deps){
      edit(s=>s.facts[key].push(dep));
      edit(s=>s.facts[key]=deps.filter(x=>x!==dep));
    }
  }
}
for(const bank of ['registers','features','flags','commands','events','results']){
  for(const key of Object.keys(model[bank])) reject(t=>t[bank][key]+=1);
}
for(const key of Object.keys(model.negotiation)) reject(t=>delete t.negotiation[key]);
for(const key of ['available','used'])for(const i of [1,2])reject(t=>t.split[key][i]+=1);
for(const key of ['queue','magic','device','version','sector'])reject(t=>t[key]++);
reject(t=>t.split.index='u8');
reject(t=>t.split.descriptor.reverse());
reject(t=>t.tables[0][1]='used');
reject(t=>t.transactions.submit.facts['indexed.chains']=['until.drained']);
const reordered=structuredClone(model);
for(const step of Object.values(reordered.transactions)){
  step.facts=Object.fromEntries(Object.entries(step.facts).reverse());
  for(const parents of Object.values(step.facts))parents.reverse();
}
reordered.tables.reverse();
reordered.features=Object.fromEntries(Object.entries(reordered.features).reverse());
assert.deepEqual(transport(reordered),linked);
// Constraining an independent table pair must change the emitted order.
// Every legal serialization remains executable with the same register oracle.
let variants=0;
const tables=model.tables.map(([name])=>'published.'+name);
for(const a of tables)for(const b of tables)if(a!==b){
  const c=tables.find(x=>x!==a&&x!==b);
  const other=structuredClone(model);
  const publication=other.transactions.activate.facts;
  publication[b]=[a];
  publication[c]=[b];
  publication['visible.tables']=[c];
  const output=transport(other);
  const offsets=[a,b,c].map(x=>model.registers[x.split('.')[1]]);
  const writes=offsets.map(offset=>output.device.indexOf('set(base,'+offset+','));
  assert.ok(writes[0]>=0&&writes[0]<writes[1]&&writes[1]<writes[2]);
  if(process.argv[2]==='--variants')console.log(JSON.stringify(output.device));
  variants++;
}
console.error('Checked',variants,'legal table schedules and rejected',refused,'invalid transports');
