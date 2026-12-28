// The lowering owns arithmetic, ordered folds and rounding. The adapter
// supplies byte widths, wire identifiers and the binary16 storage service.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {call} from './derive-contractions.mjs';
import {canContract} from '../src/prism/decoders.mjs';
import {packetPlan,definitions} from '../src/prism/activation-packets.mjs';

const ensure=ok=>{if(!ok)throw Error('Invalid activation equation');};
const binary={div:'/',mul:'*'};
function emit(term,available,used){
  if(typeof term==='string'){
    ensure(available.has(term));
    used.add(term);
    return term;
  }
  ensure(Array.isArray(term)&&term.length===3&&Object.hasOwn(binary,term[0]));
  return '('+emit(term[1],available,used)+' '+binary[term[0]]+' '+emit(term[2],available,used)+')';
}

export function lowerPacket(e){
  if(e.copy){
    ensure(Object.keys(e).length===1&&['binary32','nearestEvenBfloat'].includes(e.copy));
    const rounding=e.copy==='binary32'?'*lane':`{
            let word=lane.to_bits();
            let low=u32::from(u16::MAX);
            let parity=(word>>u16::BITS)&1;
            f32::from_bits(word.wrapping_add((low>>1)+parity)&!low)
        }`;
    return `(x:&[f32], out:&mut [u8]) -> Option<()> {
    const WIDTH:usize=core::mem::size_of::<f32>();
    if x.is_empty() || out.len()!=core::mem::size_of_val(x) { return None; }
    for (lane,dst) in x.iter().zip(out.as_chunks_mut::<WIDTH>().0) {
        let value=${rounding};
        if !lane.is_finite() || !value.is_finite() { return None; }
        *dst=value.to_le_bytes();
    }
    Some(())
}`;
  }
  ensure(Object.keys(e).every(k=>['peak','inverse','scale','store','code','sums'].includes(k)));
  const sums=e.sums==='orderedSigned16';
  ensure(sums?e.store==='binary32':e.sums===undefined&&e.store==='binary16');
  ensure(['firstSignedMaxAbs','maxAbs'].includes(e.peak));
  ensure(Array.isArray(e.code)&&e.code.length===2&&['nearestEven','nearestAway'].includes(e.code[0]));
  const available=new Set(['one','negativeLimit','positiveLimit','peak']);
  const equations=new Map([['inverse',e.inverse],['scale',e.scale]]);
  const used=new Set(),lines=[];
  // Resolve the actual dependency order, including whether zero is tested
  // on the peak or the rounded step before its reciprocal is formed.
  const terms=new Set();
  function resolve(name){
    if(available.has(name))return;
    ensure(equations.has(name)&&!terms.has(name));
    terms.add(name);
    const term=equations.get(name);
    ensure(Array.isArray(term));
    function visit(t){
      if(typeof t==='string')resolve(t);
      else{ensure(Array.isArray(t));t.slice(1).forEach(visit);}
    }
    visit(term);
    const expr=emit(term,available,used);
    if(term[0]==='div'&&['peak','scale'].includes(term[2]))
      lines.push('if '+term[2]+'==0.0 { out.fill(0); return Some(()); }');
    lines.push('let '+name+'='+expr+';','if !'+name+'.is_finite() { return None; }');
    available.add(name);
  }
  resolve('scale');resolve('inverse');
  available.add('lane');
  const scaled=emit(e.code[1],available,used);
  ensure(['lane','peak','inverse'].every(x=>used.has(x)));
  const constants=Object.entries({one:'1.0_f32',positiveLimit:'i8::MAX as f32',negativeLimit:'-(i8::MAX as f32)'})
    .filter(([name])=>used.has(name)).map(([name,expr])=>'let '+name+'='+expr+';').join('\n    ');
  const rounding=e.code[0]==='nearestEven'?'fraction>0.5 || (fraction==0.5 && whole&1!=0)':'fraction>=0.5';
  const signature=sums?'<const N:usize,const PARTS:usize>(x:&[f32;N],out:&mut [u8])':
    '<const N:usize>(x:&[f32;N],out:&mut [u8],store:impl Fn(f32)->Option<u16>)';
  return `${signature} -> Option<()> {
    const WIDTH:usize=core::mem::size_of::<${sums?'f32':'u16'}>();
    if N==0 || out.len()!=WIDTH+N${sums?'+core::mem::size_of::<[i16;PARTS]>()':''} { return None; }
    ${sums?'if PARTS==0 || N%PARTS!=0 || N/PARTS > (i16::MIN as i32 / i8::MIN as i32) as usize {return None;}':''}
    let mut peak=0.0_f32;
    for &lane in x {
        if !lane.is_finite() { return None; }
        if lane.abs()>peak.abs() { peak=${e.peak==='maxAbs'?'lane.abs()':'lane'}; }
    }
    ${constants}
    ${lines.join('\n    ')}
    let (head,body)=out.split_at_mut(WIDTH);
    head.copy_from_slice(&${sums?'scale':'store(scale)?'}.to_le_bytes());
    let (codes,${sums?'sums':'_'})=body.split_at_mut(N);
    for (&lane,code) in x.iter().zip(codes.iter_mut()) {
        let scaled=${scaled};
        if !scaled.is_finite() || scaled.abs()>-(i8::MIN as f32) { return None; }
        let whole=scaled as i32;
        let fraction=(scaled-whole as f32).abs();
        let away=${rounding};
        let exact=whole+if away {if scaled<0.0 {-1} else {1}} else {0};
        *code=exact.min(i8::MAX as i32) as i8 as u8;
    }
    ${sums?`for (part,dst) in codes.chunks_exact(N/PARTS).zip(sums.as_chunks_mut::<{core::mem::size_of::<i16>()}>().0) {
        let total=part.iter().map(|&v|i16::from(v as i8)).sum::<i16>();
        *dst=total.to_le_bytes();
    }`:''}
    Some(())
}`;
}
const binding={
  Plain:['Plain','F32','binary32'],Bfloat:['Bfloat','BF16','nearestEvenBfloat'],
  Symmetric:['Symmetric','Q8','binary16'],AffineFour:['Grouped(Encoding::AffineFour)','Q4_K','binary32'],
  AffineFive:['Grouped(Encoding::AffineFive)','Q5_K','binary32'],
  SignedSix:['Grouped(Encoding::SignedSix)','Q6_K','binary32'],
  Explicit:['Expert(Grid::Explicit)','IQ3_S','binary32'],Indexed:['Expert(Grid::Indexed)','IQ3_XXS','binary32']
};
// Wire tags live at the import boundary. Resolve both numerical views
// through the same declared consumer as its activation packet.
export function dispatch(template){
  const {consumers}=packetPlan();
  const tags=[...template.matchAll(/^const (\w+): i32 = (\d+);$/gm)];
  const types=new Map(tags.map(([,key,value])=>[key,Number(value)]));
  const byType=new Map(),reducers=[];
  for(const method of consumers.keys()){
    const [variant,wire]=binding[method];
    ensure(types.has(wire)&&canContract(types.get(wire))&&!byType.has(wire));
    byType.set(wire,variant);
    const name=call(method);
    reducers.push('Self::'+variant+' => apply!('+name+',ordered_'+name+'),');
  }
  ensure(tags.length===byType.size&&new Set(types.values()).size===byType.size);
  const cases=[...byType.keys()].map(key=>key+' => Self::'+byType.get(key)+',');
  for(const [marker,arms] of [['// @operand-formats',cases],['// @operand-reductions',reducers]]){
    ensure(template.split(marker).length===2);
    template=template.replace(marker,arms.join('\n            '));
  }
  return template;
}
export function derivePacking(equations=definitions){
  const {subject,groups,consumers}=packetPlan(equations);
  ensure(consumers.size===Object.keys(binding).length);
  const body=['// Generated by tools/derive-packing.mjs','// '+subject,'#![allow(non_snake_case,unused_parens)]'];
  const calls=[],keys=[],ports={};
  for(const [key,{equation,programs}] of groups){
    const name='packet'+calls.length;
    body.push('// '+key,'#[inline]\npub fn '+name+lowerPacket(equation));
    for(const p of programs)ports[p]=name;
    const signature=programs.map(p=>binding[p]);
    ensure(signature.every(([kind,,type])=>type===(equation.copy??equation.store)&&
      !!equation.copy===['Plain','Bfloat'].includes(kind)));
    const cases=signature.map(([kind])=>'Kind::'+kind).join(' | ');
    keys.push('        '+cases+' => '+signature[0][1]+',');
    const invoke='packing::'+name;
    const group=!!equation.sums;
    const action=equation.copy?invoke+'(x,dst)':`{
                const N:usize=${group?'LANES':'Q8_WIDTH'};
                const BYTES:usize=${group?'size_of::<Group>()':'Q8_BYTES'};
                if x.is_empty() || x.len()%N!=0 || dst.len()!=(x.len()/N).checked_mul(BYTES)? { return None; }
                for (input,target) in x.as_chunks::<N>().0.iter().zip(dst.as_chunks_mut::<BYTES>().0) {
                    ${invoke}${group?'::<N,PARTS>(input,target)':'(input,target,|s| linear::convert_float_storage(0,1,s.to_bits() as u64).ok()?.map(|v|v as u16))'}?;
                }
                Some(())
            }`;
    calls.push('            '+cases+' => '+action+',');
  }
  return {subject,ports,source:body.join('\n')+'\n',pack:calls.join('\n'),codec:keys.join('\n')};
}

export function assemble(template,derived){
  ensure(!template.includes('mod packing;'));
  function replace(input,begin,end,body){
    const i=input.indexOf(begin),j=input.indexOf(end,i+begin.length);
    ensure(i>=0&&i===input.lastIndexOf(begin)&&j>=0);
    return input.slice(0,i+begin.length)+body+input.slice(j);
  }
  const packed=replace(dispatch(template),'    fn pack(&self, x: &[f32], dst: &mut [u8]) -> Option<()> {',
    '\n    }\n    #[cfg(not(prism_direct))]', '\n        match self {\n'+derived.pack+'\n        }');
  return replace(packed,'    match Kind::parse(tag).unwrap() {','\n    }\n}',
    '\n'+derived.codec)+'\nmod packing;\n';
}
if(import.meta.main){
  const dest=process.argv[2];
  const path=join(dest,'lib.rs');
  const template=readFileSync(path,'utf8');
  const mode=process.argv[3];
  ensure(['wire','packet'].includes(mode));
  if(mode==='wire')writeFileSync(path,dispatch(template));
  else{
    const derived=derivePacking();
    writeFileSync(join(dest,'packing.rs'),derived.source);
    writeFileSync(path,assemble(template,derived));
  }
}
