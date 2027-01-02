// Reuse the independent compiled pair check. Supply multiple destinations
// in one chunk, including a cancellation at every supported coordinate.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {layout} from '../occupied/lower.mjs';
import {identity} from '../../src/prism/intent.mjs';

const {cells,terms,exponent,width}=layout;
export function vectors(){
  const one=new Uint32Array(Float32Array.of(1).buffer)[0];
  const power=e=>(e+1)*2**(layout.precision-1);
  const negative=x=>x+2**(layout.precision+layout.field-1);
  const lhs=[],rhs=[];
  for(let c=0;c<cells;c++){
    const e=c*width;
    const a=power(Math.min(e,exponent)),b=power(Math.max(0,e-exponent));
    lhs.push(a,negative(a));
    rhs.push(b,b);
  }
  assert(lhs.length<=terms&&lhs.length>cells);
  const full=Array(terms).fill(one),pad=Array(cells).fill(0);
  return [
    [lhs,rhs,0],
    [[...lhs,...full],[...rhs,...full],terms],
    [[...full,...full,one],[...full,...full,one],2*terms+1],
    [[...pad,negative(one)],[...pad,one],-1],
    [[...pad,0],[...pad,0x7fc00000],null]
  ];
}
export function expected(){
  return {samples:identity(vectors()),outcomes:vectors().map(v=>v[2])};
}
if(import.meta.main){
  const folder=process.argv[2],file=join(folder,'mixed.rs');
  const source=readFileSync('tools/subwords/edges.rs','utf8');
  const prefix=source.slice(0,source.indexOf('#[no_mangle]'));
  assert(prefix.includes('fn compare'));
  const rows=vectors().map(([x,y,z])=>{
    const array=a=>'['+a.map(i=>'f32::from_bits('+i+')').join(',')+']';
    const oracle=z===null?'None':'Some(('+z+'f32).to_bits())';
    return '{let x='+array(x)+';let y='+array(y)+';compare(&x,&y);'+
      'assert_eq!(candidate::contract(&x,&y).map(f32::to_bits),'+oracle+');}';
  });
  writeFileSync(file,prefix+'#[no_mangle] pub extern "C" fn mixed(){'+rows.join('\n')+'}');
  const wasm=join(folder,'mixed.wasm');
  execFileSync('rustc',['--edition','2021','-O','-Coverflow-checks=yes','--target','wasm32-unknown-unknown',
    '--crate-type','cdylib','-Ctarget-feature=+simd128',file,'-o',wasm]);
  new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports.mixed();
  console.log(JSON.stringify(expected(),null,2));
}
