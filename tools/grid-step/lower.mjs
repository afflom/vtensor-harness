import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {lattice,contribution,reconstruction} from '../../prism/obligations/grid-step.mjs';
import {lowerSupport} from '../../prism/obligations/support.mjs';
import {lower as affine} from '../affine-dot/lower.mjs';
import {lower as finite} from '../scaled/lower.mjs';
import {coordinates} from '../interleave/lower.mjs';
import {replace} from '../ready/lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

const read=p=>readFileSync(p,'utf8');
export function lower(emission){
  const {proof:prior,target,body,packed}=affine(emission);
  const {grid,sign,banks,code,parts,magnitudeBytes,tableBytes,codec,consumers}=prior;
  const {args}=finite().proof;
  const shape=coordinates(),width=shape.bytes;
  const data=readFileSync('prism/products/grid.bin').subarray(0,magnitudeBytes);
  const boundary=grid*code;
  const domains=[data.subarray(0,boundary),data.subarray(boundary)].map(x=>lattice(x,args,shape));
  const [{step,origin:low},{origin:high}]=domains;
  assert.equal(domains[1].step,step);
  assert.equal(parts.length*width,args.lanes);
  assert.equal(parts.length,2);
  assert.equal(width**2,args.groups*args.lanes);
  const product=contribution(parts.length),combine=reconstruction();
  const parameters=['factor'];
  for(const [i,[load,q]] of [['l','a'],['h','b']].entries()){
    parameters.push('load('+load+')',q,'sums[g*'+parts.length+'+'+i+']');
  }
  const {lines,outputs:[raw,bias]}=lowerSupport(product,parameters,{
    dot:(x,q)=>'i16x8_relaxed_dot_i8x16_i7x16('+x+','+q+')',
    add:(a,b)=>'i16x8_add('+a+','+b+')',
    widen:v=>'i32::from('+v+')',
    plus:(a,b)=>a+'+'+b,
    scale:(s,f)=>s+'*i32::from('+f+')',
    weight:(q,f)=>'i32x4_dot_i16x8('+q+',i16x8_splat('+f+'))'
  });
  const fold=lowerSupport(combine,['value','translation',String(step),'origin'],{
    mul:(a,b)=>a+'*'+b,sub:(a,b)=>a+'-'+b
  });
  const signed='(SIGNED[code][signs][lane] + '+prior.offset+') as u8';
  const table=replace(packed,signed,
    '((SIGNED[code][signs][lane] as i16 + if code < ENTRIES_PER_BANK { '+low+' } else { '+high+' }) / '+step+') as u8');
  const kernel=[...lines,'total=i32x4_add(total,'+raw+');','translation+='+bias+';'].join('\n            ');
  const loops=body+'\n            total = i32x4_add(total, i32x4_dot_i16x8(words, factor));';
  assert.equal(target.split(loops).length,consumers+1);
  let simd=target.replaceAll(loops,kernel)
    .replaceAll('input: &[i8; LANES])','input: &[i8; LANES], sums: &[i16; super::PARTS], origin: i32)')
    .replaceAll('let mut total =','let mut translation=0i32;\n        let mut total =')
    .replaceAll('i16x8_splat(factor),','factor,')
    .replaceAll('(self.scale * scale) * value as f32',
      [...fold.lines,'(self.scale * scale) * '+fold.outputs[0]+' as f32'].join('\n        '));
  simd=replace(simd,'(v128, v128, v128)','(v128, v128, i16)');
  simd=replace(simd,'for (&(a, b, factor), x) in self.groups.iter().zip(input.as_chunks::<COEFFICIENTS>().0)',
    'for (g,(&(a, b, factor), x)) in self.groups.iter().zip(input.as_chunks::<COEFFICIENTS>().0).enumerate()');
  // Form no reference to an omitted zero-block summary. The weight
  // decoder still runs before the term, including its scale check.
  const apply='let x = &*input.cast::<Activation>().add(i);\n                *sum += weight.term(x.scale, &x.codes);';
  const consume=[
    'let x = input.cast::<Activation>().add(i);',
    'let scale=(*x).scale;',
    'let origin=if $high { '+high+' } else { '+low+' };',
    'if scale!=0.0 { *sum += weight.term(scale, &(*x).codes, &(*x).sums, origin); }'
  ].join('\n                ');
  const rows=input=>{
    assert.equal(identity(input),projection.rows);
    const [family]=input.match(/macro_rules! compact \{[^]*?\n\}/g);
    assert.equal(family.split(apply).length,consumers+1);
    return replace(input,family,family.replaceAll(apply,consume));
  };
  return {simd,table,rows,kernel,fold,proof:{source:prior.source,prior:prior.prior,
    target:identity(simd),table:identity(table),consumer:identity({apply,consume}),
    key:identity([product.key,combine.key,domains,prior.key]),codec,domains,parts,
    width,consumers,groups:args.groups,grid,code,banks,sign,magnitudeBytes,tableBytes}};
}
if(import.meta.main){
  const [root,out]=process.argv.slice(2);
  const dir=join(root,'activations/src');
  const {simd,table,rows,proof}=lower(JSON.parse(read(join(out,'emission.json'))));
  assert.deepEqual(JSON.parse(read(join(root,'projection.json'))),projection);
  const input=rows(read(join(dir,'lib.rs')));
  assert.equal(identity(read(join(dir,'simd.rs'))),proof.source);
  assert.equal(identity(read(join(dir,'packed.rs'))),proof.prior);
  assert.deepEqual(readFileSync(join(dir,'grid.bin')),readFileSync('prism/products/grid.bin'));
  const constants=s=>s.slice(s.indexOf('const TABLES:'));
  assert.equal(constants(read(join(dir,'rows.rs'))),constants(read('prism/products/rows.rs')));
  writeFileSync(join(dir,'lib.rs'),input);
  writeFileSync(join(dir,'packed.rs'),table);
  writeFileSync(join(dir,'simd.rs'),simd);
  console.log(JSON.stringify(proof,null,2));
}
