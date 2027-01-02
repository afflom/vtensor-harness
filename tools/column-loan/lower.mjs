// Lower the product of the existing use relation and coefficient law.
// The owned group array stays inside its constructor. The activation
// dependent fold cannot return a reference to it.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';
import {derive,dispatch,reference} from '../linear-use/lower.mjs';
import {compose} from '../residual/lower.mjs';
import emission from '../../prism/linear-use/emission.json' with {type:'json'};
import projection from '../../prism/linear-use/projection.json' with {type:'json'};
import factor from '../../prism/residual/residual.json' with {type:'json'};

const visitor=dispatch(reference(),derive(emission).proof.predicate);
function one(text,re){
  const xs=text.match(re);
  assert.equal(xs?.length,1,String(re));
  return xs[0];
}

export function lower(source=visitor,encoding=emission){
  const {source:producer,proof}=compose(encoding);
  assert.deepEqual(proof,factor);
  const def=one(producer,/pub struct Compact \{[^]*?\n\}\n\nimpl Compact \{[^]*?\n\}/g);
  const field=one(def,/groups: \[.+\],/g);
  const consume=def.slice(def.indexOf('pub fn term('));
  let view=replace(def,'struct Compact {',"struct Compact<'a> {");
  view=replace(view,'impl Compact {',"impl Compact<'_> {");
  view=replace(view,field,field.replace(': ',": &'a "));
  view=replace(view,'            groups,','            groups: &groups,');
  const setup=one(def,/pub fn read<const HIGH: bool>[^]*?let block = Encoded::<HIGH>::read\(raw\)\?;/g);
  view=replace(view,setup,"pub fn scoped<const HIGH: bool>(block: Encoded<'_, HIGH>, use_value: impl FnOnce(&Compact<'_>)) {");
  view=replace(view,'Some(Self {','use_value(&Compact {');
  // Array::from_fn returns an owned temporary. Emit the complete finite
  // result in its use site without an intermediate publication.
  const build=one(def,/let groups = core::array::from_fn\(\|g\| \{[^]*?\n        \}\);/g);
  const group=build.slice(build.indexOf('{'),-2);
  const indices=Array.from({length:proof.groups},(_,i)=>i);
  view=replace(view,build,'let group = |g: usize| '+group+';\n        let groups = ['+
    indices.map(i=>'group('+i+')').join(', ')+'];');
  assert(view.endsWith(consume));

  const visit=one(source,/unsafe fn visit<[^]*?\n\}/g);
  const fold=one(visit,/for \(sum, &input\) in [^]*?\n            \}/g);
  const decode=one(visit,/let weight = prepare\(block\).*?;/g);
  let loan=replace(visit,'fn visit<','fn loan<');
  loan=replace(loan,', W, const',', const HIGH: bool, const');
  loan=replace(loan,'Option<W>',"Option<rows::packed::Encoded<'block, HIGH>>");
  loan=replace(loan,'&W,',"&rows::simd::Compact<'_>,");
  loan=replace(loan,fold,'rows::simd::Compact::scoped(weight, |weight| {\n            '+
    replace(fold,'&weight','weight')+'\n            });');
  assert(loan.includes(decode));
  let text=replace(source,visit,visit+'\n\n#[inline(always)]\n'+loan);
  text=replace(text,'($span:expr,','($visitor:ident, $type:tt, $span:expr,');
  text=replace(text,'visit::<_, _, { $span }>','$visitor::<_, $type, { $span }>');
  const shared='rows::simd::Compact::read::<$high>';
  const read='rows::packed::Encoded::<$high>::read';
  const calls=[];
  text=text.replace(/program!\([^]*?\n *\);/g,call=>{
    const scoped=call.includes(shared);
    if(scoped){
      assert(call.includes(read));
      call=replace(call,shared,read);
    }
    calls.push(scoped);
    return replace(call,'program!(',scoped?'program!(loan, $high,':'program!(visit, _,');
  });
  assert.equal(calls.filter(Boolean).length,1);
  assert.equal(calls.length,source.split('program!(').length-1);
  const span=s=>s.slice(s.indexOf('unsafe fn visit<'),s.indexOf('// The embedding provider grants'));
  assert.equal(identity(span(source)),projection.linear.write);
  const simd=replace(producer,def,view);
  return {simd,program:text,relation:{factor:identity(proof),scope:proof.scope,
    input:projection.linear.write,output:identity(span(text)),producer:identity(simd),
    field,indices,group:identity(group),decode:identity(decode),fold:identity(fold),consume:identity(consume)}};
}

if(import.meta.main){
  const root=process.argv[2],dir=join(root,'activations/src');
  const read=f=>readFileSync(f,'utf8');
  const lib=join(dir,'lib.rs'),file=join(dir,'simd.rs');
  assert.equal(identity(read(lib)),projection.rows);
  assert.equal(identity(read(file)),factor.input);
  assert.deepEqual(JSON.parse(read(join(root,'projection.json'))),projection);
  const {simd,program,relation}=lower(read(lib),JSON.parse(read(join(root,'../results/emission.json'))));
  assert.deepEqual(relation,lower().relation);
  writeFileSync(file,simd);
  writeFileSync(lib,program);
  console.log(JSON.stringify(relation,null,2));
}
