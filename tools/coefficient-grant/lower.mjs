// Give a preparation its final storage for the lifetime of a visit.
// Specialize only the providers whose Block construction we can inspect.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';
import {lower as interleave} from '../interleave/lower.mjs';
import {reference,dispatch} from '../linear-use/lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

const read=p=>readFileSync(p,'utf8');
const raw=read('prism/products/rows.rs');
const basis=interleave(raw);
const host=dispatch(reference(),projection.linear.predicate);
function span(text,begin,end){
  const i=text.indexOf(begin),j=text.indexOf(end,i);
  assert(i>=0&&j>i);
  return text.slice(i,j);
}
const decoder=s=>span(s,'pub struct Block {','#[derive(Default, Clone, Copy)]');
const visitor=s=>{
  const seal='|sum| sum.is_finite().then_some(sum)\n);';
  const text=span(s,'unsafe fn visit<',seal)+seal;
  assert.equal(text.split('program!(').length,s.split('program!(').length);
  return text;
};

export function prepare(rows=basis.rows,order='group'){
  const mixed=typeof order==='object';
  let predicate;
  if(mixed){
    const names=bind().families.map(f=>f.encoding);
    assert.deepEqual(Object.keys(order),names);
    assert.deepEqual(new Set(Object.values(order)),new Set(['group','block']));
    predicate='matches!(kind, '+names.filter(n=>order[n]==='group').map(n=>'Encoding::'+n).join(' | ')+')';
  }else assert(['group','block'].includes(order));
  const input=decoder(rows);
  assert.equal(input,decoder(basis.rows));
  const locals=[...input.matchAll(/let mut (\w+) = (\[0; \w+\]);/g)];
  assert.deepEqual(locals.map(m=>m[1]),['coefficients','minima']);
  let output=replace(input,'impl Block {','impl Default for Block {\n    fn default() -> Self { Self { '+
    locals.map(([,name,init])=>name+': '+init).join(', ')+', scale: 0., minimum: None } }\n}\n\nimpl Block {');
  output=replace(output,'pub fn prepare(kind: Encoding, bytes: &[u8]) -> Option<Self>',
    'pub fn prepare(&mut self, kind: Encoding, bytes: &[u8]) -> Option<()>');
  for(const [statement,name] of locals)output=replace(output,statement,'let '+name+' = &mut self.'+name+';');
  const value=span(output,'        Some(Self {','\n    }\n}');
  output=replace(output,value,'        self.scale = scale;\n        self.minimum = minimum;\n        Some(())');
  // Both codec arms finish a whole group before starting the next.
  // The permutation preserves each half-group. Move it to the last
  // writer so the compiler can shuffle the producer registers directly.
  const reorder=span(output,'        // Pair positions','        self.scale =');
  const body=span(reorder,'        #[cfg','\n        }\n')+'\n        }';
  if(order==='block')return replace(rows,input,output);
  output=replace(output,reorder,mixed?'        if !'+predicate+' {\n'+body+'\n        }\n':'');
  const writers=[...output.matchAll(/for \(g, row\) in coefficients\.chunks_exact_mut\(GROUP\)\.enumerate\(\) \{[^]*?\n                \}/g)];
  assert.equal(writers.length,2);
  const shuffle=replace(mixed?'if '+predicate+' {\n'+body+'\n}':body,'coefficients.as_chunks_mut','row.as_chunks_mut');
  for(const [loop] of writers){
    assert(loop.includes('for (l, c) in row.iter_mut().enumerate()'));
    output=replace(output,loop,loop.slice(0,loop.lastIndexOf('\n'))+'\n'+
      shuffle.split('\n').map(l=>'            '+l).join('\n')+'\n                }');
  }
  output=replace(output,'impl Block {','const _: () = assert!(LANES.is_multiple_of(GROUP) && GROUP.is_multiple_of(HALF_GROUP));\nimpl Block {');
  return replace(rows,input,output);
}
export function bind(lib=host){
  const input=visitor(lib);
  assert.equal(input,visitor(host));
  const visit=span(input,'unsafe fn visit<','\n}\n')+'\n}';
  let into=replace(visit,'fn visit<','fn visit_into<');
  into=replace(into,' W, const WIDTH',' W: Default, const WIDTH');
  into=replace(into,"Fn(&'block [u8]) -> Option<W>","Fn(&'block [u8], &mut W) -> Option<()>");
  into=replace(into,'    for (strip,','    let mut weight = W::default();\n    for (strip,');
  into=replace(into,'let weight = prepare(block)','prepare(block, &mut weight)');
  let output=replace(input,'($span:expr, $name:ident,','($visit:ident, $span:expr, $name:ident,');
  output=output.replaceAll('visit::<','$$visit::<');
  const families=[];
  output=output.replace(/program!\([^]*?\n *\);/g,call=>{
    const inplace=call.includes('rows::Block::prepare(');
    if(inplace){
      const names=[...input.matchAll(/grouped!\((\w+), (\w+)\);/g)].map(([,name,encoding])=>({name,encoding}));
      families.push(...names);
      call=replace(call,'|data| rows::Block::prepare(', '|data, target: &mut rows::Block| target.prepare(');
    }
    return replace(call,'program!(',inplace?'program!(visit_into,':'program!(visit,');
  });
  assert.equal(output.split('program!(visit').length,input.split('program!(').length);
  assert.deepEqual(families.map(f=>f.encoding),span(raw,'pub enum Encoding {','\n}').split('\n').slice(1).map(l=>l.trim().slice(0,-1)));
  output=replace(output,visit,visit+'\n#[inline(always)]\n'+into);
  return {lib:replace(lib,input,output),families};
}
export function derive(order='group'){
  const {lib,families}=bind();
  return {order,families,relation:basis.proof.relation,host:identity(visitor(host)),binding:identity(visitor(lib)),
    original:identity(decoder(basis.rows)),target:identity(decoder(prepare(basis.rows,order))),predecessor:projection.rows};
}
if(import.meta.main){
  const order=JSON.parse(process.argv[3]);
  const dir=join(process.argv[2],'activations/src');
  const file=join(dir,'lib.rs'),blocks=join(dir,'rows.rs');
  const input=read(file),rows=read(blocks);
  assert.equal(identity(input),projection.rows);
  const {lib}=bind(input),result=prepare(rows,order);
  writeFileSync(file,lib);
  writeFileSync(blocks,result);
  console.log(JSON.stringify({...derive(order),source:identity(rows),result:identity(result),lib:identity(lib)},null,2));
}
