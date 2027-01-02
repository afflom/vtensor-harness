import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {derive,dispatch,stream} from '../tools/coefficient-stream/lower.mjs';
import {bind} from '../tools/coefficient-grant/lower.mjs';
import {lower} from '../tools/interleave/lower.mjs';
import {oracle} from '../tools/coefficient-stream/oracle.mjs';
import {coverage,verify} from '../tools/coefficient-stream/verify.mjs';

const dir='prism/coefficient-stream';
const read=name=>JSON.parse(readFileSync(dir+'/'+name+'.json'));

test('only the last live use within a singleton strip can elide the prepared block',()=>{
  const lib=dispatch();
  const visit=lib.slice(lib.indexOf('unsafe fn visit_into'),lib.indexOf('\n}',lib.indexOf('unsafe fn visit_into')));
  const plan=derive();
  const relation=plan.predicate.lines.join('\n').replaceAll('columns.len()','inputs.len()');
  const positions=['columns.chunks(WIDTH)',relation,'if '+plan.predicate.outputs[0]+' {',
    'consume(&mut sums[0]', '} else {','W::default()', 'prepare(block, &mut weight)',
    'sums.iter_mut().zip(inputs)','apply(sum, &weight','finish(sum)','output.add'].map(term=>visit.indexOf(term));
  assert(positions.every((p,i)=>p>=0&&(!i||p>positions[i-1])));
  assert.throws(()=>dispatch(bind().lib.replace('prepare(block, &mut weight)','prepare(block, &weight)')));
});

test('group production and SIMD consumption stay private through the last fallible scale',()=>{
  const source=lower(readFileSync('prism/products/rows.rs','utf8')).rows;
  assert.throws(()=>stream(source.replace('w.scale * d','d * w.scale')));
  const rows=stream(source);
  const direct=rows.slice(rows.indexOf('pub fn consume('),rows.indexOf('pub fn apply('));
  assert(!direct.includes('coefficients'));
  assert(direct.includes('let mut row = [0i16; GROUP]'));
  const fold=direct.indexOf('self.sums.iter_mut()');
  assert(fold>direct.lastIndexOf('?')&&fold>direct.lastIndexOf('i32x4_dot_i16x8'));
  assert(!direct.slice(0,fold).includes('self.'));
});

test('singleton and shared outputs agree with the original WASM for the full sweeps',async()=>{
  assert.deepEqual(await oracle(),read('oracle'));
});

test('linked evidence covers every released shape, tail and digest',()=>{
  const rows=read('rows');
  assert.equal(coverage(rows).shapes,rows.records.length);
  const changed=structuredClone(rows);
  changed.records[0].widths[0]='0'.repeat(changed.records[0].digest.length);
  assert.throws(()=>coverage(changed));
  rows.records.pop();
  assert.throws(()=>coverage(rows));
});

test('Prism replays the sealed browser plan and independent fulfillment measurements',async()=>{
  assert.equal(await verify(dir),read('equivalence').checkpoint.checkpointKappa);
});
