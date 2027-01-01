// Derive the layout of a private signed block from the current consumer.
// Only the resolved representation crosses its first publication fence.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import {lowerSupport} from '../../prism/obligations/support.mjs';
import {transpose} from '../../prism/obligations/permutation.mjs';
import {derive} from '../linear-use/lower.mjs';
import {layout as format} from '../grid-index/lower.mjs';
import {coordinates} from '../interleave/lower.mjs';
import {replace} from '../ready/lower.mjs';
import admission from '../../prism/capabilities.json' with {type:'json'};
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const input=read('tools/browser-ranks.rs');
export function lower(emission,src=input){
  const {v,w}=emission;
  const {guest}=bindLifecycle({...admission,validation:v,wasm:w});
  const {proof}=derive(emission),{bytes,words}=coordinates();
  const {byte,grid,sign}=format();
  assert.equal(bytes*2,proof.lanes);
  assert.equal(grid,Math.log2(sign));
  // Follow the two swizzles to their activation operands in rank order.
  const pairs=[...src.matchAll(/pair\((lo|hi), (\w+)\)/g)];
  assert.deepEqual(pairs.map(m=>m[1]),['lo','hi']);
  const loads=[...src.matchAll(/let (\w+) = v128_load\(p\.add\(g \* 2(?: \+ (\d+))?\)\);/g)];
  assert.deepEqual(loads.map(m=>m[2]===undefined?0:Number(m[2])),[0,1]);
  const names=loads.map(m=>m[1]);
  const shuffles=[...src.matchAll(/let (\w+) =\s+i8x16_shuffle::<([\d, ]+)>\((\w+), (\w+)\);/g)];
  assert.deepEqual(shuffles.map(m=>m[1]),pairs.map(m=>m[2]));
  const reads=shuffles.map(m=>{
    assert.deepEqual(m.slice(3),names);
    const ids=m[2].split(',').map(Number);
    assert.equal(ids.length,bytes);
    return ids;
  });
  assert.equal(src,input);
  const {program,layout}=transpose(reads,byte,grid,(a,b)=>guest.kappa_eval(a,b));
  const {shift,lower:mask}=layout;
  const index=layout.bytes.join(', ');
  const {lines,outputs:[target]}=lowerSupport(program,['ordered'],{
    right:x=>'u16x'+words+'_shr('+x+', '+shift+')',
    left:x=>'i16x'+words+'_shl('+x+', '+shift+')',
    select:x=>'v128_and('+x+', u16x'+words+'_splat('+mask+'))',
    xor:(a,b)=>'v128_xor('+a+', '+b+')'
  });
  let source=src;
  for(const [i,[call,rank]] of pairs.entries()){
    source=replace(source,shuffles[i][0],'');
    source=replace(source,call,'pair('+rank+', '+names[i]+')');
  }
  const write='p.write(Block::read(grid, source).unwrap_or_else(|| unreachable()));';
  const value=write.slice('p.write('.length,-2);
  const store=[
    'let mut block = '+value+';',
    'for ids in &mut block.ranks {',
    '    let v = v128_load(ids.as_ptr().cast());',
    '    let ordered = i8x'+bytes+'_shuffle::<'+index+'>(v, v);',
    ...lines.map(line=>'    '+line),
    '    v128_store(ids.as_mut_ptr().cast(), '+target+');',
    '}','p.write(block);'
  ];
  source=replace(source,write,store.join('\n                ')).replace(/ +\n/g,'\n');
  const symbols=read('prism/products/symbols.rs');
  assert(symbols.includes('dst.ranks[g][i * 2] = a;')&&symbols.includes('dst.ranks[g][i * 2 + 1] = b;'));
  // Check the signed partial bound again for the new lane ordering.
  const limit=2**(byte*2-1);
  const partial=proof.lanes/words;
  assert(Number.isSafeInteger(partial)&&partial*Math.abs(Number(proof.bounds.stages[0][0]))*2**(byte-1)<limit);
  return {source,proof:{source:identity(src),target:identity(source),symbols:identity(symbols),layout,
    admission:w.blake3,groups:proof.groups,lanes:proof.lanes,partial,integer:proof.integer,grid:proof.grid,bounds:proof.bounds}};
}
if(import.meta.main){
  const [root,file]=process.argv.slice(2);
  const {source,proof}=lower(JSON.parse(readFileSync(file)));
  const ranks=join(root,'ranks.rs');
  assert.equal(readFileSync(ranks,'utf8'),input);
  assert.equal(identity(readFileSync(join(root,'symbols.rs'),'utf8')),proof.symbols);
  writeFileSync(ranks,source);
  console.log(JSON.stringify(proof,null,2));
}
