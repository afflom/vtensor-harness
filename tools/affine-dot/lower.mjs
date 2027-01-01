// Bind the same certified coefficient translation to both consumers.
// Renaming the static rejects any unconverted user at link time.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {affineDot} from '../../prism/obligations/affine-dot.mjs';
import {lowerSupport} from '../../prism/obligations/support.mjs';
import {coordinates} from '../interleave/lower.mjs';
import {layout} from '../grid-index/lower.mjs';
import {derive,evidence} from '../linear-use/lower.mjs';
import {lower as finite} from '../scaled/lower.mjs';
import {replace} from '../ready/lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

const read=p=>readFileSync(p,'utf8');
export function lower(emission){
  const {target:source,proof:prior}=derive(emission);
  assert.deepEqual(evidence(prior),projection.linear);
  const {grid,banks,code,sign,codec}=layout();
  const {args}=finite().proof;
  const {offset,top,bounds,parts,program}=affineDot(args,coordinates());
  const original=read('prism/products/packed.rs');
  const old='VECTORS_BY_SIGN',next='TRANSLATED_WORDS';
  const packed=replace(replace(original,old,next),'SIGNED[code][signs][lane] as u8',
    '(SIGNED[code][signs][lane] + '+offset+') as u8');
  const expressions=source.match(/let pair =\s*\|w, v\| [^\n]+\n +let words = [^\n]+;/g);
  assert.equal(expressions.length,source.split(old).length-1);
  assert.equal(new Set(expressions).size,1);
  const [expression]=expressions;
  const bindings=Array.from(expression.matchAll(/pair\((\w+), (load\(\w+\))\)/g),m=>[m[2],m[1]]);
  assert.deepEqual(bindings,[['load(l)','a'],['load(h)','b']]);
  assert.equal(bindings.length,parts.length);
  const {lines,outputs}=lowerSupport(program,['u8x16_splat('+offset+')',...bindings.flat()],{
    dot:(x,y)=>'i16x8_relaxed_dot_i8x16_i7x16('+x+','+y+')',
    subtract:(x,y)=>'i16x8_sub('+x+','+y+')',
    add:(x,y)=>'i16x8_add('+x+','+y+')'
  });
  assert.equal(outputs.length,1);
  const body=[...lines,'let words='+outputs[0]+';'].join('\n            ');
  const target=source.replaceAll(old,next).replaceAll(expression,body);
  const proof={source:prior.target,target:identity(target),prior:identity(original),table:identity(packed),
    key:program.key,codec,offset,top,bounds,parts,grid,banks,code,sign,consumers:expressions.length,
    magnitudeBytes:grid*banks*code,tableBytes:grid*banks*code*sign};
  return {target,packed,body,proof};
}

if(import.meta.main){
  const [root,out]=process.argv.slice(2);
  const dir=join(root,'activations/src');
  const {target,packed,proof}=lower(JSON.parse(read(join(out,'emission.json'))));
  assert.deepEqual(JSON.parse(read(join(root,'projection.json'))),projection);
  assert.equal(identity(read(join(dir,'lib.rs'))),projection.rows);
  assert.equal(identity(read(join(dir,'simd.rs'))),proof.source);
  assert.equal(identity(read(join(dir,'packed.rs'))),proof.prior);
  assert.deepEqual(readFileSync(join(dir,'grid.bin')),readFileSync('prism/products/grid.bin'));
  const constants=s=>s.slice(s.indexOf('const TABLES:'));
  assert.equal(constants(read(join(dir,'rows.rs'))),constants(read('prism/products/rows.rs')));
  writeFileSync(join(dir,'packed.rs'),packed);
  writeFileSync(join(dir,'simd.rs'),target);
  console.log(JSON.stringify(proof,null,2));
}
