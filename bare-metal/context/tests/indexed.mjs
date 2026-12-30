// Compile the general indexed language on a rectangular family absent from
// the firmware ABI. Compute expected products independently with BigInt.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {indexed} from '../system/indexed.mjs';
import {runtimeCompiler} from '../system/contract.mjs';

const {kappa}=await runtimeCompiler(resolve(process.env.HARNESS||'../..'));
// left has shape [i,k]. Derive i from a distinct extent, avoiding any
// relationship between k and j, including when the two lengths happen to agree.
const axes=[['i',['out','bias']],['j',['bias']],['k',['right','bias']]];
const def={
  ports:[['left','i8','read',['i','k']],['right','i8','read',['k','j']],
    ['bias','i64','read',['j']],['out','i64','write',['i','j']]],
  axes,outer:['i','j'],reduce:['k'],write:[],
  state:[['total','i64','bias',['add','total',['mul',['as_i64','left'],['as_i64','right']]]]],
  result:'total',nonempty:['i','j','k']
};
const compile=d=>indexed(d,['i8','i64'],kappa);
const {source,symbol}=compile(def);
const transposed=structuredClone(def);
transposed.ports[1][3].reverse();
assert.notEqual(compile(transposed).identity,compile(def).identity);
const test=[source,'fn main(){'];
for(const [m,n,k] of [[1,1,1],[2,3,4],[7,2,3],[4,4,4]]) {
  const signed=i=>BigInt((i*73)%256-128);
  const a=Array.from({length:m*k},(_,i)=>signed(i));
  const b=Array.from({length:k*n},(_,i)=>signed(i+3));
  const bias=Array.from({length:n},(_,i)=>BigInt(i)-1n);
  const output=[];
  for(let i=0;i<m;i++)for(let j=0;j<n;j++){
    let value=bias[j];
    for(let l=0;l<k;l++)value+=a[i*k+l]*b[l*n+j];
    output.push(value);
  }
  const bytes=x=>'&['+x.map(v=>BigInt.asUintN(8,v)).join(',')+']';
  test.push('let mut y=[0i64;'+output.length+'];',
    symbol+'('+bytes(a)+','+bytes(b)+',&['+bias.join(',')+'],&mut y).unwrap();',
    'assert_eq!(y,['+output.join(',')+']);');
}
test.push('let mut y=[0i64;1];',
  'assert_eq!('+symbol+'(&[1],&[1],&[i64::MAX],&mut y),None);',
  'assert_eq!('+symbol+'(&[1],&[1],&[],&mut y),None);',
  'assert_eq!('+symbol+'(&[1],&[1,2],&[1],&mut y),None);',
  'assert_eq!(y,[0]);','}');
const dir=mkdtempSync(join(tmpdir(),'prism-indexed-'));
try {
  const file=join(dir,'verify.rs'),binary=join(dir,'verify');
  writeFileSync(file,test.join('\n'));
  execFileSync('rustc',['--edition=2021','-O',file,'-o',binary],{stdio:'inherit'});
  execFileSync(binary,[],{stdio:'inherit'});
  console.log('Verified rectangular indexed products, ordered bias, layout identity and checked overflow');
} finally {
  rmSync(dir,{recursive:true,force:true});
}
