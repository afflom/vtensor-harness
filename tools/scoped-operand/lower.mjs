// Eliminate ownership transfer at a closed construction/use boundary.
// Both array producers, all checks and every numerical use are inherited.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {derive,dispatch,reference} from '../linear-use/lower.mjs';
import {replace} from '../ready/lower.mjs';
import {lower as interleave} from '../interleave/lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

const read=f=>readFileSync(f,'utf8');
const baseline=interleave(read('prism/products/rows.rs')).rows;
const visitor=dispatch(reference(),derive().proof.predicate);
const span=s=>{
  const end=s.indexOf('\n);',s.lastIndexOf('program!('));
  assert(end>0);
  const block=s.slice(s.indexOf('unsafe fn visit<'),end+'\n);'.length);
  assert.equal(block.split('program!(').length,s.split('program!(').length);
  return block;
};
function unique(s,re){
  const hits=s.match(re);
  assert.equal(hits?.length,1,String(re));
  return hits[0];
}

export function scope(source=baseline){
  assert.equal(identity(source),identity(baseline));
  const def=unique(source,/pub struct Block \{[^]*?\n\}\n\nimpl Block \{[^]*?\n\}/g);
  const arrays=[...def.matchAll(/^    (\w+): (\[[^\n]+\]),$/gm)];
  assert(arrays.length);
  let view=replace(def,"struct Block {","struct Block<'a> {");
  view=replace(view,"impl Block {","impl Block<'_> {");
  for(const [,field,ty] of arrays){
    view=replace(view,field+': '+ty,field+": &'a "+ty);
    view=replace(view,'            '+field+',','            '+field+': &'+field+',');
  }
  view=replace(view,'pub fn prepare(kind: Encoding, bytes: &[u8]) -> Option<Self>',
    "#[inline(always)]\n    pub fn scoped(kind: Encoding, bytes: &[u8], use_value: impl FnOnce(&Block<'_>)) -> Option<()>");
  view=replace(view,'Some(Self {','Some(use_value(&Block {');
  view=replace(view,'\n        })\n    }','\n        }))\n    }');
  const inherited=def.slice(def.indexOf('if bytes.len()'),def.indexOf('Some(Self'));
  assert(view.includes(inherited));
  return {body:replace(source,def,view),fields:arrays.map(([,k,t])=>[k,t]),inherited:identity(inherited)};
}

export function lower(source=visitor,rows=baseline){
  const {body,fields,inherited}=scope(rows);
  const input=span(source);
  assert.equal(input,span(visitor));
  // Monomorphize the existing loop at exactly the call sites of the
  // constructor. Other representations keep their own ownership types.
  const loop=unique(input,/unsafe fn visit<[^]*?\n\}/g);
  const use=unique(loop,/for \(sum, &input\) in [^]*?\n            \}/g);
  const prepare=unique(loop,/let weight = prepare\(block\)([^\n]*);/g);
  const sameFailure=prepare.slice(prepare.indexOf('.unwrap'));
  const apply=unique(loop,/impl Fn\(&mut A, &W,[^)]+\)/g);
  let scoped=replace(loop,'fn visit<','fn scoped<');
  scoped=replace(scoped,'apply: '+apply,'apply: F');
  scoped=replace(scoped,', W, const',', F: '+apply.replace('impl ','').replace('&W',"&rows::Block<'_>")+', const');
  scoped=replace(scoped,"prepare: impl Fn(&'block [u8]) -> Option<W>",'kind: rows::Encoding');
  scoped=replace(scoped,prepare+'\n            '+use,
    'rows::Block::scoped(kind, block, |weight| {\n            '+replace(use,'&weight','weight')+'\n            })'+sameFailure);
  let text=replace(input,loop,loop+'\n\n#[inline(always)]\n'+scoped);
  text=replace(text,'($span:expr,','($visitor:ident, $span:expr,');
  text=replace(text,'visit::<_, _, { $span }>','$visitor::<_, _, { $span }>');
  const calls=[];
  text=text.replace(/program!\([^]*?\n *\);/g,call=>{
    const producer='|data| rows::Block::prepare(rows::Encoding::$kind, data)';
    const eligible=call.includes(producer);
    calls.push(eligible);
    if(eligible)call=replace(call,producer,'rows::Encoding::$kind');
    return replace(call,'program!(',eligible?'program!(scoped,':'program!(visit,');
  });
  assert(calls.some(Boolean)&&calls.length===input.split('program!(').length-1);
  assert(!text.includes('Block::prepare'));
  const symbols=[...input.matchAll(/^grouped!\((\w+), (\w+)\);/gm)].map(([,fn,codec])=>[fn,codec]);
  assert(symbols.length);
  const proof={prior:projection.rows,producer:identity(rows),fields,inherited,
    uses:identity(use),failure:identity(sameFailure),symbols,borrow:identity(body),
    input:identity(input),output:identity(text)};
  return {body,program:replace(source,input,text),proof};
}

if(import.meta.main){
  const {admit}=await import('./admit.mjs');
  const permission=await admit();
  const root=process.argv[2],dir=join(root,'activations/src');
  const file=join(dir,'lib.rs'),rows=join(dir,'rows.rs');
  const src=read(file);
  assert.equal(identity(src),projection.rows);
  assert.deepEqual(JSON.parse(read(join(root,'projection.json'))),projection);
  const {body,program,proof}=lower(src,read(rows));
  assert.deepEqual(proof,lower().proof);
  writeFileSync(rows,body);
  writeFileSync(file,program);
  console.log(JSON.stringify({permission,proof,program:identity(program)}));
}
