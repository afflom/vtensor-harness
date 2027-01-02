import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {bind,derive,prepare} from '../tools/coefficient-grant/lower.mjs';
import {lower} from '../tools/interleave/lower.mjs';
import {resolve} from '../tools/coefficient-grant/schedule.mjs';
import {linked,verify} from '../tools/coefficient-grant/verify.mjs';
import {oracle} from '../tools/coefficient-grant/oracle.mjs';

const read=name=>JSON.parse(readFileSync('prism/coefficient-grant/'+name+'.json'));
test('typed coefficients are private until every decode obligation succeeds',()=>{
  const rows=lower(readFileSync('prism/products/rows.rs','utf8')).rows;
  const value=prepare(rows);
  assert(value.includes('let coefficients = &mut self.coefficients;'));
  assert(value.includes('let minima = &mut self.minima;'));
  assert(!value.includes('let mut coefficients = [0; LANES];\n        let mut minima'));
  assert(value.includes('self.minimum = minimum;'));
  assert.equal(value.slice(value.indexOf('pub struct Accumulator')),rows.slice(rows.indexOf('pub struct Accumulator')));
  assert.throws(()=>prepare(rows.replace('code |=','code ^=')));
  assert.throws(()=>prepare(rows,{}));
  const {lib}=bind();
  assert.equal(lib.split('program!(visit_into,').length,2);
  const start=lib.indexOf('unsafe fn visit_into');
  const ready=lib.indexOf('prepare(block, &mut weight).unwrap_or_else',start);
  assert(start>=0&&ready>start&&ready<lib.indexOf('apply(sum, &weight',start));
  assert.throws(()=>bind(lib));
});
test('measured prices affect placement only under equal operands and outputs',()=>{
  const a=read('group-rows'),b=read('block-rows');
  const schedule=resolve(a,b);
  assert.deepEqual(schedule,read('schedule'));
  assert.deepEqual(derive(schedule.order).order,read('program').order);
  for(const r of b.records)r.times[1]=r.times[0].map(()=>Number.MAX_SAFE_INTEGER);
  assert.equal(resolve(a,b).order,'group');
  b.records[0].widths.pop();
  assert.throws(()=>resolve(a,b));
});
test('poisoned blocks and original products agree for the chosen binding',async()=>{
  assert.deepEqual(await oracle(read('program').order),read('oracle'));
});
test('row evidence requires complete widths and the absence of bulk copies',()=>{
  const r=read('rows');
  linked(r);
  const stats=Object.values(r.modules[1].stats)[0];
  stats.copies++;
  assert.throws(()=>linked(r));
  stats.copies--;
  r.records[0].widths.pop();
  assert.throws(()=>linked(r));
});
test('Console binds the preparation plans, causal history and browser costs',async()=>{
  assert.equal(await verify('prism/coefficient-grant'),read('equivalence').checkpoint.checkpointKappa);
});
