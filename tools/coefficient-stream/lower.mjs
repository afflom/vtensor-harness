// Restrict the producer to the domain of its next dot. Keep the original
// shared block when another column still needs these coefficients.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';
import {lower} from '../interleave/lower.mjs';
import {prepare,bind,derive as grant} from '../coefficient-grant/lower.mjs';
import selected from '../../prism/coefficient-grant/program.json' with {type:'json'};
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

const read=f=>readFileSync(f,'utf8');
const basis=lower(read('prism/products/rows.rs')).rows;
function span(text,begin,end){
  const i=text.indexOf(begin),j=text.indexOf(end,i);
  assert(i>=0&&j>i,begin);
  return text.slice(i,j);
}
function one(text,re){
  const matches=[...text.matchAll(re)];
  assert.equal(matches.length,1,re.source);
  return matches[0][0];
}

export function stream(rows=basis){
  assert.equal(identity(rows),selected.source);
  const shared=prepare(rows,selected.order);
  const input=span(rows,'impl Block {','#[derive(Default, Clone, Copy)]');
  const apply=span(rows,'    pub fn apply(&mut self, w: &Block','    pub fn finish(');
  const simd=span(apply,'            use core::arch::wasm32::*;', '        #[cfg(not');
  const init=span(simd,'use core::arch::wasm32::*;', '            for (a, b)');
  const dot=span(simd,'                let x = crate::coordinates::activation(b);','\n            }');
  const lanes=span(simd,'            [\n','\n        };');
  const permutation=one(input,/crate::coordinates::weight\(group\);/g);
  const fold=span(apply,'        let scale = w.scale','\n    }\n')
    .replace(/w\s*\.(scale|minimum|minima)/g,'$1');
  assert(!/\bw\b/.test(fold));
  let produce=span(input,'        if bytes.len()', '        // Pair positions');
  produce=replace(produce,'let mut coefficients = [0; LANES];',init.trimEnd());
  const writers=[...produce.matchAll(/for \(g, row\) in coefficients\.chunks_exact_mut\(GROUP\)\.enumerate\(\) \{[^]*?\n                \}/g)];
  assert.equal(writers.length,2);
  for(const [writer] of writers){
    const body=writer.slice(writer.indexOf('{')+1,writer.lastIndexOf('\n'));
    assert(body.includes('for (l, c) in row.iter_mut().enumerate()'));
    produce=replace(produce,writer,
      'for (g, group) in codes.as_chunks::<GROUP>().0.iter().enumerate() {\n'+
      '                    let mut row = [0i16; GROUP];'+body+'\n'+
      '                    for (a,b) in row.as_chunks_mut::<HALF_GROUP>().0.iter_mut()\n'+
      '                        .zip(group.as_chunks::<HALF_GROUP>().0) {\n'+
      '                        '+replace(permutation,'(group)','(a)')+'\n'+
      dot.replace(/^/gm,'        ')+'\n                    }\n                }');
  }
  assert(!produce.includes('coefficients'));
  // The parts are private until every fallible scale read succeeds.
  const args=span(apply,'d: f32, codes:',') {');
  const method='    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]\n'+
    '    #[inline(always)]\n    pub fn consume(&mut self, kind: Encoding, bytes: &[u8], '+args+') -> Option<()> {\n'+
    produce+'        let partial = '+lanes.trim()+';\n'+fold+'\n        Some(())\n    }\n';
  return replace(shared,'impl Accumulator {','impl Accumulator {\n'+method);
}

export function dispatch(lib=bind().lib){
  const visitor=span(lib,'unsafe fn visit_into<','\n}\n');
  assert.equal(visitor,span(bind().lib,'unsafe fn visit_into<','\n}\n'));
  const loop=span(visitor,'        for (i, block)', '        for (j, &sum)');
  const failure=one(loop,/\.unwrap_or_else\([^\n]+;/g);
  const {lines,outputs:[single]}=projection.linear.predicate;
  const once=lines.join('\n').replaceAll('columns.len()','inputs.len()');
  const produce=span(loop,'        for (i, block)','\n            prepare');
  const slot='    let mut weight = W::default();\n';
  let next=replace(visitor,slot,'');
  next=replace(next,'    finish: impl Fn(A) -> Option<f32>,',
    "    finish: impl Fn(A) -> Option<f32>,\n    consume: impl Fn(&mut A, &'block [u8], *const u8, usize) -> Option<()>,");
  next=replace(next,loop,'        '+once+'\n        if '+single+' {\n    '+produce+
    '\n                consume(&mut sums[0], block, inputs[0], i)'+failure+
    '\n            }\n        } else {\n        '+slot+loop.replace(/^ /gm,'     ')+'        }\n');
  const apply=one(lib,/\|sum: &mut rows::Accumulator, weight, input, i\| \{[^]*?\n            \}/g);
  const consume=replace(replace(apply,'sum.apply(weight,','sum.consume(rows::Encoding::$kind, weight,'),'&x.sums);','&x.sums)');
  let out=replace(lib,visitor,next);
  out=replace(out,'$visit:ident, $span:expr','$visit:ident $([$direct:expr])?, $span:expr');
  out=replace(out,'                $apply,\n                $finish,',
    '                $apply,\n                $finish,\n                $($direct,)?');
  return replace(out,'program!(visit_into,','program!(visit_into ['+consume+'],');
}

export function derive(){
  const {source,result,lib,...proof}=selected;
  assert.deepEqual(grant(selected.order),proof);
  const signature=code=>identity(span(code,'unsafe fn visit_into<','\ngrouped!('));
  return {relation:proof.relation,families:proof.families,shared:identity(selected),
    linear:projection.linear.decision,predicate:projection.linear.predicate,
    before:signature(bind().lib),after:signature(dispatch()),rows:identity(stream())};
}
if(import.meta.main){
  const dir=join(process.argv[2],'activations/src');
  const host=join(dir,'lib.rs'),blocks=join(dir,'rows.rs');
  const source=read(blocks),input=read(host);
  assert.equal(identity(input),selected.predecessor);
  assert.equal(identity(source),selected.source);
  const shared=bind(input).lib;
  assert.equal(identity(shared),selected.lib);
  assert.equal(identity(prepare(source,selected.order)),selected.result);
  const lib=dispatch(shared),rows=stream(source);
  const proof=derive();
  assert.equal(identity(rows),proof.rows);
  assert.equal(identity(span(lib,'unsafe fn visit_into<','\ngrouped!(')),proof.after);
  writeFileSync(host,lib);
  writeFileSync(blocks,rows);
  console.log(JSON.stringify({...proof,result:identity(rows),lib:identity(lib)},null,2));
}
