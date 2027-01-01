import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fibres,relation} from '../prism/obligations/column-fibres.mjs';
import {compile,level,names} from '../tools/column-fibres/lower.mjs';

const {domain,levels}=compile();
const classify=relation(domain);
function gcd(a,b){return b===0?a:gcd(b,a%b);}
function canonical(xs){
  const d=xs.reduce((g,n)=>gcd(g,Math.abs(n)),0);
  if(!d)return null;
  const sign=Math.sign(xs.find(x=>x));
  return {key:xs.map(x=>x/d*sign).join(','),scale:d*sign};
}
function oracle(x,y){
  const a=canonical(x),b=canonical(y);
  if(!a)return 'zero';
  if(!b||b.key!==a.key)return 'independent';
  return a.scale===b.scale?'equal':a.scale===-b.scale?'opposite':'proportional';
}
test('the compiled relation agrees with primitive coordinates, including zero pivots and signed extrema',()=>{
  const m=domain.input,alphabet=[-m,-m+1,-2,-1,0,1,2,m-1];
  const vectors=alphabet.flatMap(x=>alphabet.map(y=>[x,y]));
  for(const a of vectors)for(const b of vectors){
    const label=classify(a,b);
    assert.equal(label,oracle(a,b));
    if(label==='zero'||label==='independent')continue;
    const dot=x=>x[0]*domain.coefficient-x[1];
    const p=canonical(a).scale,q=canonical(b).scale;
    assert.equal(Math.abs(dot(a)%p),0);
    assert.equal(dot(a)/p*q+0,dot(b));
  }
  assert.throws(()=>classify([],[]));
  assert.throws(()=>classify([0],[0,1]));
  assert.throws(()=>classify([m],[1]));
  assert.throws(()=>fibres({...domain,bits:Math.log2(m)*2+1}));
});
test('the generated observer retains coordinate, orientation and disjoint incidence across supports',()=>{
  const dir=mkdtempSync(join(tmpdir(),'prism-columns-'));
  try{
    const {width}=domain;
    const base=Array.from({length:width},(_,i)=>i%5-2);
    const v=[base.map(()=>0),base,base.map(x=>-x),base.map(x=>x*2),base,
      base.map((x,i)=>i?x:-domain.input),base.map((x,i)=>i?x:0)];
    const entries=Object.entries(levels);
    const src=`#include <stdbool.h>
      #include <stdint.h>
      #include <stdio.h>
      #include <stddef.h>
      typedef struct { int8_t qs[${width}]; } block_q8_K;
      int main(void){
        enum { ${names.map(k=>'prism_'+k).join(', ')}, prism_fields };
        double prism_dispatch[prism_fields]={0};
        const block_q8_K data[]={${v.map(x=>'{{'+x.join(',')+'}}').join(',')}};
        const int64_t matrix_row_counts[]={sizeof(data)/sizeof(*data)};
        const void *wdata=data;
        const int e=0,b=0,ne01=1;
        bool leaf=false;
        ${entries.map(([id,n])=>level(id,n,'const size_t offset=j*sizeof(*data);')).join('\n')}
        if(!leaf)return 1;
        for(int i=0;i<prism_fields;i++)printf("%.0f\\n",prism_dispatch[i]);
      }`;
    const program=join(dir,'observe');
    execFileSync('cc',['-std=c11','-O2','-xc','-','-o',program],{input:src});
    const numbers=execFileSync(program,{encoding:'utf8'}).trim().split('\n').map(Number);
    assert.equal(numbers.length,names.length);
    const output=Object.fromEntries(names.map((name,i)=>[name,numbers[i]]));
    for(const [prefix,n] of entries){
      const expected={empty:0,duplicate:0,opposite:0,proportional:0,independent:0,absent:0};
      for(let k=0;k<width;k+=n){
        const groups=new Map();
        for(const x of v){
          const part=canonical(x.slice(k,k+n));
          if(!part){expected.empty+=n;continue;}
          const {key,scale}=part;
          if(!groups.has(key))groups.set(key,new Set());
          const known=groups.get(key);
          expected[known.has(scale)?'duplicate':known.has(-scale)?'opposite':known.size?'proportional':'independent']+=n;
          known.add(scale);
        }
        if(!groups.size)expected.absent+=n;
      }
      for(const [key,value] of Object.entries(expected))assert.equal(output[prefix+'_'+key],value);
    }
  }finally{rmSync(dir,{recursive:true,force:true});}
});

import {packing,bound} from '../tools/column-fibres/bound.mjs';

test('byte support retains each coordinate guard and counts overlapping byte owners',()=>{
  const image={name:'pair',size:2,start:0,lanes:4,bytes:[[0,1],[0,1,2]]};
  const levels={block:4,grid:2,scalar:1};
  assert.deepEqual(packing(image,levels).pressure,{block:0,grid:2,scalar:0});
  assert.throws(()=>packing({...image,bytes:[[],[0,1]]},levels));
  assert.throws(()=>packing({...image,bytes:[[0,1],[4]]},levels));
  const text=['Indexed','Explicit'].map(name=>name+' 2 0 4\n0 0 1 0 0 1\n0 1 1 0 0 1\n1 0 1 1 0 1\n1 1 1 1 0 1').join('\n');
  const summary={block:{width:4,absent:0},grid:{width:2,absent:2},scalar:{width:1,absent:3}};
  assert.equal(bound(text,summary).upperBytes,2);
  assert.throws(()=>bound(text,{...summary,grid:{width:2,absent:1}}));
});
