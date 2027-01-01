// Factor the admitted table lookup before either compact consumer runs.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {orientation} from '../../prism/obligations/orientation.mjs';
import {lowerSupport} from '../../prism/obligations/support.mjs';
import {coordinates} from '../interleave/lower.mjs';
import {layout} from '../grid-index/lower.mjs';
import {derive,evidence} from '../linear-use/lower.mjs';
import {replace} from '../ready/lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

const read=p=>readFileSync(p,'utf8');
const indices=n=>Array.from({length:n},(_,i)=>i);
export function lower(emission){
  const {target:source,proof:prior}=derive(emission);
  assert.deepEqual(evidence(prior),projection.linear);
  const {grid,byte,words,banks,code,sign,codec}=layout();
  const {bytes:lanes}=coordinates();
  const extent=grid*words;
  const [producer]=source.match(/let at = \|i: usize\| \{[^]*?i16x8_splat\(factor\),/g);
  const [lookup]=producer.match(/let bits = [^]*?\[bits as usize\]/);
  const [address]=lookup.match(/bank \* ENTRIES_PER_BANK \+ codes\[i\] as usize/);
  assert.equal(lookup,'let bits = (signs[i / 2] >> ((i % 2) * MASK_BITS)) & super::LOW;\n'+
    '                VECTORS_BY_SIGN['+address+'][bits as usize]');
  const table=replace(producer.slice(0,producer.indexOf('};\n            (')+2),lookup,
    'i32::from_le_bytes(super::TABLES.as_chunks::<MASK_BITS>().0['+address+'])');
  const vectors=[...producer.matchAll(/i32x4\((at\(\d+\)(?:, at\(\d+\))*)\)/g)];
  const parts=vectors.map(([,calls])=>[...calls.matchAll(/at\((\d+)\)/g)]
    .flatMap(([,word])=>indices(grid).map(i=>Number(word)*grid+i)));
  assert.deepEqual(parts.flat(),indices(extent));
  assert.equal(extent/byte,Int32Array.BYTES_PER_ELEMENT);
  const {program,projections,selectors}=orientation({extent,lanes,byte},parts);
  const bind=(map,emit)=>Object.fromEntries(Object.entries(map).map(([id,x])=>[id,v=>emit(v,x.join(','))]));
  const {lines,outputs}=lowerSupport(program,['signs',...vectors.map(([v])=>v)],{
    broadcast:s=>'i32x4_splat(i32::from_le_bytes('+s+'))',
    ...bind(projections,(s,p)=>'i8x16_shuffle::<'+p+'>('+s+','+s+')'),
    ...bind(selectors,(s,m)=>'v128_and('+s+',u8x16('+m+'))'),
    nonzero:x=>'i8x16_ne('+x+',i8x16_splat(0))',
    orient:(x,m)=>'i8x16_sub(v128_xor('+x+','+m+'),'+m+')'
  });
  const body=[table,...lines].join('\n            ');
  const sites=source.split(producer);
  assert.equal(sites.length,3); // Compact::read and the fused Encoded::term
  const target=sites.join(body+'\n            ('+outputs.join(',')+',i16x8_splat(factor),');
  const magnitudeBytes=banks*code*grid;
  const proof={source:prior.target,target:identity(target),key:program.key,codec,
    plane:extent/byte,parts,grid,byte,lanes,banks,code,sign,magnitudeBytes,
    signedBytes:magnitudeBytes*sign,consumers:sites.length-1};
  return {target,body,outputs,proof};
}

if(import.meta.main){
  const [root,out]=process.argv.slice(2);
  const file=join(root,'activations/src/simd.rs');
  const {target,proof}=lower(JSON.parse(read(join(out,'emission.json'))));
  assert.deepEqual(JSON.parse(read(join(root,'projection.json'))),projection);
  assert.equal(identity(read(file)),proof.source);
  for(const f of ['packed.rs','grid.bin']){
    assert.deepEqual(readFileSync(join(root,'activations/src',f)),readFileSync('prism/products/'+f));
  }
  const constants=s=>s.slice(s.indexOf('const TABLES:'));
  assert.equal(constants(read(join(root,'activations/src/rows.rs'))),constants(read('prism/products/rows.rs')));
  writeFileSync(file,target);
  console.log(JSON.stringify(proof,null,2));
}
