// The same indexed visit can bind a prepared activation and vary the
// coefficient row. Derive that dual placement from the existing visit,
// retaining the original coefficient layout and term body.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {derive,storage} from '../column-domain/domain.mjs';
import {compile} from '../column-domain/lower.mjs';
import {replace} from '../ready/lower.mjs';
import {lower} from './lower.mjs';

const raw=readFileSync(new URL('../browser-ranks.rs',import.meta.url),'utf8');
const slice=(text,a,b)=>{
  const start=text.indexOf(a),end=text.indexOf(b,start);
  assert(start>=0&&end>start);
  return text.slice(start,end);
};
export function transposeVisit(emission){
  const {source:weight,proof}=lower(emission);
  const {placement}=compile(emission);
  const {layout,heights,grant}=placement;
  const shuffle=slice(raw,'let p = a.codes','// The alphabet');
  const term=slice(raw,'unsafe fn term','// SAFETY:');
  const reduction=slice(raw,'let n = i32x4_extract_lane','// SAFETY:');
  const read=slice(raw,'let p = rank.add(k);','for (sum, &x)');
  const finish=raw.match(/grid\.normalize\(sums\[j\]\)[^;]+?\(\)\)/)[0];
  // Free axes of the visit are the activation column then the weight row.
  // Release each activation block only after every local row has used it.
  const relation=derive({prepare:identity(shuffle),apply:identity(term),finish:identity(finish)},emission);
  const {workers,reads,carriers}=relation.scope;
  assert.deepEqual(workers,[0]);
  assert.deepEqual(reads[0].sharedOver,[1]);
  assert.deepEqual(carriers[0].ordered,[2]);
  const scratch=proof.groups*proof.lanes*Int8Array.BYTES_PER_ELEMENT;
  const cost=storage(layout);
  const peak=Math.max(...heights.map((height,i)=>{
    const {area,bytes}=cost(i+1,height,scratch/layout.scalar);
    assert(area<=grant.area&&bytes<=grant.bytes);
    return bytes;
  }));
  const group='[(v128,v128); rows::SUMS]';
  const applied=replace(replace(term,'alphabet: v128','alphabet: v128, view: &'+group),
    shuffle,'let (even,odd) = view[g];\n        ');
  assert(applied.endsWith(reduction));
  const producer=replace(replace(read,'strip == 0','j == 0'),'rank.add(k)','rank.add(index)');
  const stage=replace(producer,'raw.add(k * stride)','raw.add(index * stride)');
  const first=raw.indexOf('    const LANES: usize');
  assert(first>raw.indexOf('let columns ='));
  const prefix=replace(replace(raw.slice(0,first),term,applied),'pitch: usize,','pitch: usize,\n    height: usize,');
  // The caller owns a private tile through the whole ordered reduction.
  // A first visit initializes its slot and the last visit normalizes it.
  // No intermediate result is exposed as a completed output.
  const activation=prefix+[
    '    assert!(height > 0 && height <= pitch);',
    '    let blocks = n / rows::LANES;',
    '    for (j,&x) in columns.iter().enumerate() {',
    '        for k in 0..blocks {',
    '            let a = &*x.add(k);',
    '            let view: '+group+' = core::array::from_fn(|g| {',
    '                '+shuffle.trim(),
    '                (even,odd)',
    '            });',
    '            for r in 0..height {',
    '                let index = r * blocks + k;',
    '                '+stage.trim(),
    '                let slot = out.add(j * pitch + r);',
    '                let mut sum = if k == 0 { 0f32 } else { slot.read() };',
    '                sum += term(&*p, a, alphabet, &view);',
    '                slot.write(if k+1 == blocks { '+replace(finish,'sums[j]','sum')+' } else { sum });',
    '            }',
    '        }',
    '    }',
    '}',''
  ].join('\n');
  const programs={original:raw,weight,activation};
  const binding={relation,placement,scratch,peak,sources:Object.fromEntries(
    Object.entries(programs).map(([k,code])=>[k,identity(code)]))};
  return {binding,programs};
}
