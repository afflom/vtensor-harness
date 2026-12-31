import {alphabet} from '../system/alphabet.mjs';
// Exercise the complete row programs with each admitted carrier in isolation.
// Never modify the active realization or publish a changed model receipt.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {integers} from '../system/integer.mjs';
import {representations} from '../system/fields.mjs';
import {runtimeCompiler} from '../system/contract.mjs';
import {resolveProjection} from '../system/projections.mjs';
import {contractions} from '../system/rows.mjs';

const harness=resolve(process.env.HARNESS||'../..');
const {admit,kappa}=await runtimeCompiler(harness);
const execution=file=>admit(JSON.parse(readFileSync(file))).execution;
const spec=execution('system/decoder.json');
const {projection}=execution('system/console.json');
const {units}=representations(spec.representations,projection);
const words=alphabet(spec.equivalence.substitutions.alphabet,units).source;
if(process.argv.includes('--evidence')) {
  const {source,evidence}=integers(spec.integer,units,kappa);
  if(process.argv.includes('--linked'))assert.equal(words+source,readFileSync('.local/system/integer.rs','utf8'));
  const wires={};
  for(const [tag,unit] of units)if(unit.integer) {
    const plan=evidence.get(unit.basis);
    const identity=kappa(Buffer.from(JSON.stringify(plan)));
    assert.ok(source.includes('fn integer_'+identity.slice(7)+'<'));
    wires[tag]={identity,plan};
  }
  console.log(JSON.stringify(wires,null,2));
  process.exit(0);
}
const domain=await resolveProjection(harness);
const programs={};
for(const type of spec.integer.realization.signed) {
  const test=structuredClone(spec.integer);
  test.realization.signed=[type];
  const {source,outputs}=integers(test,units,kappa);
  assert.deepEqual([...new Set(outputs.values())],[type]);
  const {rows}=contractions(spec.contractions,domain,units,outputs);
  assert.ok(rows.includes('type Atom=(f32,f32,'+type+',);'));
  programs[type]={integer:words+source,rows};
}
console.log(JSON.stringify(programs));
