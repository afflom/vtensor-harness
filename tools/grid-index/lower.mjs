// Factor the signed dictionary address over the encoded group. A single
// address vector determines every immutable value consumed by the columns.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {support,lowerSupport} from '../../prism/obligations/support.mjs';
import {coordinates} from '../interleave/lower.mjs';
import {lower as finite} from '../scaled/lower.mjs';
import {replace} from '../ready/lower.mjs';

const read=name=>readFileSync(new URL('../../'+name,import.meta.url),'utf8');
export function layout(){
  const {proof}=finite();
  const {words,bits}=coordinates();
  const grid=Uint32Array.BYTES_PER_ELEMENT;
  const byte=bits/(words*Uint16Array.BYTES_PER_ELEMENT);
  const code=2**byte,sign=2**grid;
  assert.equal(words*grid,proof.lanes);
  assert.equal(words,byte);
  assert.equal(grid*2,byte);
  const size=readFileSync(new URL('../../prism/products/grid.bin',import.meta.url)).length;
  const banks=(size-code/2)/grid/code;
  assert.equal(banks,1+2); // One indexed bank and the two halves selected by the high bit.
  const span=code*sign;
  assert(span*banks<=2**(bits/words));
  return {grid,words,byte,code,sign,span,banks,codec:identity(proof)};
}

export function relation(explicit){
  assert.equal(typeof explicit,'boolean');
  const inputs={codes:'codes',masks:'signs'};
  const operators={},expressions={};
  const types={...inputs};
  function add(key,operation,result,...args){
    const d={args:args.map(k=>types[k]),result,pure:true};
    if(operators[operation])assert.deepEqual(operators[operation],d);
    operators[operation]=d;
    expressions[key]=[operation,...args];
    types[key]=result;
    return key;
  }
  const low=add('low','widen','words','codes');
  const mask=add('pairs','separate','words','masks');
  const body=add('body','shift','words',low);
  let address=add('index','union','words',body,mask);
  if(explicit){
    inputs.upper=types.upper='bits';
    const plane=add('plane','expand','words','upper');
    address=add('full','union','words',address,plane);
  }
  return support({inputs,operators,expressions,roots:[address]});
}

function emit(explicit,l,addresses=false){
  const {grid,span,words,sign,code}=l;
  const masks=Array.from({length:words},(_,i)=>2**i);
  const graph=relation(explicit);
  const ports=explicit?['codes','signs','high']:['codes','signs'];
  const {lines,outputs:[result]}=lowerSupport(graph,ports,{
    widen:c=>'u16x8_extend_low_u8x16(i64x2_splat(i64::from_le_bytes(*'+c+')))',
    // Each byte packs two orientations. Spread the upper one into the
    // adjacent byte before widening both indices to the dictionary word.
    separate:s=>'{ let m=u16x8_extend_low_u8x16(i32x4_splat(i32::from_le_bytes('+s+'))); '+
      'u16x8_extend_low_u8x16(v128_and(v128_or(m,i16x8_shl(m,'+grid+')),u8x16_splat('+(sign-1)+'))) }',
    shift:x=>'i16x8_shl('+x+','+grid+')',
    union:(a,b)=>'v128_or('+a+','+b+')',
    expand:h=>'v128_and(i16x8_ne(v128_and(u16x8_splat(u16::from('+h+')),u16x8('+masks.join(',')+')),i16x8_splat(0)),u16x8_splat('+span+'))'
  });
  const offset=explicit?span:0;
  const extent=(explicit?2:1)*code*sign;
  const indices=masks.map((_,i)=>{
    const index=offset+'+(usize::from(u16x8_extract_lane::<'+i+'>('+result+')) & '+(extent-1)+')';
    return addresses?index:'VECTORS_BY_SIGN.as_flattened()['+index+']';
  });
  return {key:graph.key,body:lines.join('\n                ')+'\n                ['+indices.join(',\n                 ')+']'};
}

// The diagnostic exposes the same indices before dictionary lookup,
// including coordinates whose table values happen to be identical.
export function addressBody(explicit){return emit(explicit,layout(),true).body;}

export function lower(input=read('tools/packed-simd.rs')){
  assert.equal(input,read('tools/packed-simd.rs'));
  const domain=layout();
  const branches=[false,true].map(b=>emit(b,domain));
  const [key]=input.match(/            let at = \|i: usize\| \{[^]*?\n            \};/g);
  assert(key.includes('VECTORS_BY_SIGN[bank * ENTRIES_PER_BANK + codes[i] as usize][bits as usize]'));
  assert(key.includes('let bits = (signs[i / 2] >> ((i % 2) * MASK_BITS)) & super::LOW;'));
  assert(key.includes('1 + ((high >> i) & 1) as usize'));
  const calls=Array.from(input.matchAll(/\bat\((\d+)\)/g),m=>Number(m[1]));
  assert.deepEqual(calls,Array.from({length:domain.words},(_,i)=>i));
  const source=replace(input,key,`            let words = if HIGH {
                ${branches[1].body}
            } else {
                ${branches[0].body}
            };
            let at = |i:usize| words[i];`);
  return {source,proof:{domain,keys:branches.map(b=>b.key),input:identity(input),target:identity(source)}};
}
if(import.meta.main){
  const file=name=>join(process.argv[2],name);
  const {source,proof}=lower(readFileSync(file('simd.rs'),'utf8'));
  for(const name of ['packed.rs','grid.bin']){
    assert.deepEqual(readFileSync(file(name)),readFileSync(new URL('../../prism/products/'+name,import.meta.url)));
  }
  writeFileSync(file('simd.rs'),source);
  console.log(JSON.stringify(proof,null,2));
}
