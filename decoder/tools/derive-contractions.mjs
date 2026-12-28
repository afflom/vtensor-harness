// Lower a typed reduction into an ordered packet loop. Weight access
// supplies exact integer or binary32 observations. No labels, row counts,
// layer widths, routing ordinals or provider names occur in this grammar.
import {contracts,reductionIdentity,coefficientViews,coefficientReduction} from '../src/prism/contractions.mjs';
import {writeFileSync} from 'node:fs';

const ensure=ok=>{if(!ok)throw Error('Invalid contraction domain');};
const f='f32',wide='f64',integer='i32';
const io={coefficient:f,activation:f};
const scaled={scale:f,factor:f,integer};
const grouped={scale:f,factor:f,partial:'i32[]'};
const affine={...grouped,minimum:f,correction:integer};
// Equality of port types alone supplies no evidence that adjacent
// coordinates carry equal scales. The decoder's grouping law is a
// separate access obligation. The Rust walker supplies both halves.
const sharedScaleAndMinimum=Object.freeze({scope:'group',fields:['scale','minimum']});
const access={
  Plain:['WORD','WORD',io],Bfloat:['HALF','WORD',io],
  Symmetric:['Q8_BYTES','Q8_BYTES',scaled],
  AffineFour:['Encoding::AffineFour.bytes()','PACKET',affine,sharedScaleAndMinimum],
  AffineFive:['Encoding::AffineFive.bytes()','PACKET',affine,sharedScaleAndMinimum],
  SignedSix:['Encoding::SignedSix.bytes()','PACKET',grouped],
  Explicit:['Grid::Explicit.bytes()','PACKET',scaled],
  Indexed:['Grid::Indexed.bytes()','PACKET',scaled]
};
const binary={add32:['+',f],sub32:['-',f],mul32:['*',f],div32:['/',f],add64:['+',wide]};
export const call=name=>name.replace(/[A-Z]/g,x=>'_'+x.toLowerCase()).slice(1);
function compile(term,domain,used){
  if(typeof term==='string'){
    ensure(Object.hasOwn(domain,term));
    used.add(term);
    const type=domain[term];
    return [type,term==='zero'?'0.0_f32':term==='gridWidth'?'(GRID as f32)':
      term+(type.endsWith('[]')?'[lane]':'')];
  }
  ensure(Array.isArray(term)&&typeof term[0]==='string');
  const [op,...args]=term;
  const [[a,x]=[],[b,y]=[]]=args.map(arg=>compile(arg,domain,used));
  if(op==='fold32'){
    ensure(args.length===2&&a===f&&b==='f32[]'&&args[1]==='lanes');
    return [f,'lanes.into_iter().fold('+x+', |a, b| a + b)'];
  }
  if(op==='round'||op==='widen'){
    ensure(args.length===1&&(op==='widen'?a===f:[integer,wide,'i32[]'].includes(a)));
    const type=op==='widen'?wide:f;
    return [a.endsWith('[]')?type+'[]':type,'('+x+' as '+type+')'];
  }
  ensure(Object.hasOwn(binary,op)&&args.length===2);
  const [symbol,type]=binary[op];
  for(const t of [a,b])ensure(t===type||t===type+'[]');
  return [a===type&&b===type?type:type+'[]','('+x+' '+symbol+' '+y+')'];
}

export function lowerContraction(name,{state,output},factored=false){
  ensure(Object.hasOwn(access,name));
  ensure(typeof factored==='boolean');
  const [weight,input,ports,shared]=access[name],keys=Object.keys(state);
  const variables={},initial=[],updates=[],used=new Set();
  for(const k of keys){
    ensure(k==='lanes'||k==='total');
    const type=k==='lanes'?'f32[]':ports===io?wide:f;
    variables[k]=type;
    initial.push('let mut '+k+' = '+(type==='f32[]'?'[0.0_f32; SUMS]':'0.0_'+type)+';');
    const observed=new Set();
    const [actual,expr]=compile(state[k],{...ports,[k]:type},observed);
    ensure(actual===type&&observed.has(k));
    for(const p of observed)used.add(p);
    updates.push(type==='f32[]'?'for lane in 0..SUMS { lanes[lane] = '+expr+'; }':k+' = '+expr+';');
  }
  ensure(Object.keys(ports).every(p=>used.has(p)));
  const read=new Set();
  const [type,result]=compile(output,{...variables,zero:f,gridWidth:f},read);
  ensure(type===f&&keys.every(k=>read.has(k)));
  const method=call(name);
  // The two affine planes share a scale and minimum per full group.
  // Other packet families keep their previously derived integer access.
  if(shared)ensure(shared.scope==='group'&&shared.fields.every(field=>used.has(field)));
  const reader=factored&&shared?'factors::':'';
  return `#[inline]
pub fn ${method}(w: &[u8], x: &[u8]) -> Option<f32> {
    const STRIDE: usize = ${weight};
    const INPUT: usize = ${input};
    if w.is_empty() || w.len() % STRIDE != 0 || x.len() != (w.len()/STRIDE).checked_mul(INPUT)? { return None; }
    ${initial.join('\n    ')}
    for (w,x) in w.as_chunks::<STRIDE>().0.iter().zip(x.as_chunks::<INPUT>().0) {
        let (${Object.keys(ports).join(', ')}) = ${reader}read_${method}(w,x)?;
        ${updates.join('\n        ')}
    }
    let result = ${result};
    result.is_finite().then_some(result)
}
`;
}
// Move independent binary32 products into SIMD lanes. Only a left fold
// can consume them. Splitting an add tree or changing the accumulator
// type would change the numerical contract.
const observation={scale:f,integer};
const minimum={...observation,minimum:f,correction:integer};
const plain={value:f};
const visits={Plain:[null,plain],Bfloat:[null,plain],
  Symmetric:['visit_symmetric',observation,'Q8_WIDTH'],
  AffineFour:['visit_affine::<false>',minimum,'LANES'],
  AffineFive:['visit_affine::<true>',minimum,'LANES'],
  SignedSix:['visit_signed_six',observation,'LANES'],
  Explicit:['visit_grid::<true>',observation,'LANES'],
  Indexed:['visit_grid::<false>',observation,'LANES']
};
export function lowerCoefficients(name,view,law,ordered=true){
  ensure(Object.hasOwn(visits,name));
  const [visit,ports,block]=visits[name], [stride]=access[name];
  const used=new Set(),[decoded,decode]=compile(view,{...ports,gridWidth:f},used);
  ensure(decoded===f&&Object.keys(ports).every(p=>used.has(p)));
  const {state,output}=law;
  ensure(Object.keys(state).length===1&&Array.isArray(state.total));
  const [op,prior,term]=state.total;
  const domain=op==='add64'?wide:f;
  ensure(state.total.length===3&&prior==='total'&&['add32','add64'].includes(op));
  const product=domain===wide?term[1]:term,observed=new Set();
  if(domain===wide)ensure(term[0]==='widen'&&term.length===2);
  const [type,expr]=compile(product,io,observed);
  ensure(type===f&&observed.has('activation')&&observed.has('coefficient'));
  const reads=new Set();
  const [result,emit]=compile(output,{total:domain},reads);
  ensure(result===f&&reads.has('total'));
  const step=domain===wide?'total += f64::from(item);':'total += item;';
  const method=call(name);
  const combine=`let coefficient = ${decode};
            ${expr}`;
  const body=visit?`
    const N: usize = ${block};
    if x.len() != (w.len()/STRIDE).checked_mul(N*WORD)? { return None; }
    for (packet,input) in w.as_chunks::<STRIDE>().0.iter().zip(x.as_chunks::<{N*WORD}>().0) {
        let x = input.as_chunks::<{HALF_GROUP*WORD}>().0;
        ${visit}(packet,|pos,${Object.keys(ports).join(', ')}|{
            let words=x[pos].as_chunks::<WORD>().0;
            let terms:[f32; HALF_GROUP]=core::array::from_fn(|lane| {
                let activation=f32::from_le_bytes(words[lane]);
                let integer=integer[lane];
                ${combine}
            });
            for item in terms { ${step} }
        })?;
    }`:`
    if x.len() != (w.len()/STRIDE).checked_mul(WORD)? { return None; }
    const WIDTH:usize = size_of::<u128>()/WORD;
    let (weights,tail)=w.as_chunks::<STRIDE>().0.as_chunks::<WIDTH>();
    let (inputs,last)=x.as_chunks::<WORD>().0.as_chunks::<WIDTH>();
    let apply=|w:&[u8;STRIDE],x:&[u8;WORD]| {
        let (value, activation)=read_${method}(w,x).unwrap();
        ${combine}
    };
    for (a,b) in weights.iter().zip(inputs) {
        let terms:[f32;WIDTH]=core::array::from_fn(|i|apply(&a[i],&b[i]));
        for item in terms { ${step} }
    }
    for (a,b) in tail.iter().zip(last) {
        let item=apply(a,b);
        ${step}
    }`;
  return `#[inline]
pub fn ${ordered?'ordered_':''}${method}(w: &[u8], x: &[u8]) -> Option<f32> {
    const STRIDE: usize = ${stride};
    if w.is_empty() || w.len()%STRIDE!=0 { return None; }
    let mut total=0.0_${domain};
    ${body}
    let result=${emit};
    result.is_finite().then_some(result)
}
`;
}

// The masked observation of one field is invariant under a wider
// logical shift if it cannot see the adjacent byte. The Rust access
// module establishes the field bounds for each admitted plane.
export function derive(factored=false){
  ensure(typeof factored==='boolean');
  const lanes=factored?'u16x8':'u8x16';
  const programs=Object.entries(contracts).flatMap(([,family])=>Object.entries(family.programs));
  ensure(programs.length===Object.keys(access).length&&new Set(programs.map(([name])=>name)).size===programs.length);
  return '// Generated by tools/derive-contractions.mjs\n// '+reductionIdentity+'\n'+
    programs.flatMap(([name,program])=>[
      access[name][2]===io?lowerCoefficients(name,coefficientViews[name],program,false):lowerContraction(name,program,factored),
      lowerCoefficients(name,coefficientViews[name],coefficientReduction)
    ]).join('\n')+`
#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
mod planes {
    pub(super) use core::arch::wasm32::{${lanes}_shr as right, ${lanes}_shl as left};
}
`+(factored?'#[path="factors.rs"] mod factors;\n':'');
}
if(import.meta.main)writeFileSync(new URL('../prism/products/contractions.rs',import.meta.url),derive());
