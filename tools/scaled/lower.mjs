// Lower the immutable prefix of an exact indexed product at the lexical
// boundary granted by the operand compiler. Floating scales stay outside.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {finite,ranges,lowerFinite} from '../../prism/obligations/finite.mjs';
import {realize} from '../../prism/obligations/demand.mjs';
import {coordinates} from '../interleave/lower.mjs';

const read=name=>readFileSync(new URL('../../'+name,import.meta.url),'utf8');
export function contraction({columns,groups,lanes,magnitude,factor,activation}){
  const plan=finite({axes:['column','group','lane'],partition:['column'],reduce:['lane','group'],
    ports:[{axes:['group','lane'],interval:[-magnitude,magnitude]},
      {axes:['group'],interval:[1,factor]},{axes:columns,interval:activation}],write:['column']});
  const {words,sums,bits}=coordinates();
  const bounds=ranges(plan,{1:groups,2:lanes},bits/sums);
  // Keep the polynomial over the varying port factored. Substituting
  // a value at the cut is equivalent to multiplying by that value at
  // use time. Materialize only the coefficient, never a table of Q8s.
  const {build,evaluate}=lowerFinite(plan,[],{
    tabulate:(axis,next)=>next(axis),fold:(axis,next)=>next(axis),
    input:(slot,axes)=>[{slot,axes}],domain:(_,__,next)=>next([{slot:plan.cut.slot}]),
    multiply:(x,y)=>x.concat(y),index:(slot,axes)=>({slot,axes}),
    lookup:(shape,index)=>({shape,index})
  });
  const variable=build.pop();
  assert.equal(variable.slot,evaluate.index.slot);
  assert.deepEqual(evaluate.shape,evaluate.index.axes);
  const [lo,hi]=bounds.stages[build.length-1].map(BigInt);
  const limit=1n<<BigInt(bits/words-1);
  assert(lo>=-limit&&hi<limit,'Scaled operand overflow');
  const dependencies=realize(plan.region,{
    lend(slot,axes,body){return {...body,[axes.length]:[slot,...(body[axes.length]??[])]};},
    evaluate(){},publish(){},parallel(){return {};}
  });
  assert.deepEqual(dependencies,{0:build.map(p=>p.slot),1:[variable.slot]});
  assert.deepEqual(build.map(p=>p.axes),[evaluate.shape,evaluate.shape.slice(0,1)]);
  assert.deepEqual(plan.graph.manifest.ports[2].axes,[0,1,2]);
  assert.equal(lanes%words,0);
  return {key:plan.key,dependencies,coefficient:build,application:evaluate,bounds,words,groups,lanes};
}
export function lower(input=read('tools/packed-simd.rs'),grid=readFileSync(new URL('../../prism/products/grid.bin',import.meta.url))){
  // The admitted SIMD program binds both contiguous halves in this order.
  assert.equal(input,read('tools/packed-simd.rs'));
  assert.deepEqual(grid,readFileSync(new URL('../../prism/products/grid.bin',import.meta.url)));
  const {bytes,words}=coordinates();
  const byteBits=Math.log2(Uint8Array.of(-1)[0]+1);
  const signed=2**(byteBits-1);
  const magnitudes=grid.subarray(0,-signed);
  const magnitude=Math.max(...magnitudes);
  const args={columns:['column','group','lane'],groups:byteBits,lanes:Uint32Array.BYTES_PER_ELEMENT*byteBits,
    magnitude,factor:1+2*(2**(byteBits/2)-1),activation:[-signed,signed-1]};
  const proof=contraction(args);
  const halves=[...input.matchAll(/i32x4\((at\(\d+\)(?:, at\(\d+\))*)\),/g)];
  const at=halves.flatMap(m=>Array.from(m[1].matchAll(/at\((\d+)\)/g),m=>Number(m[1])));
  assert.deepEqual(at,Array.from({length:args.lanes/Int32Array.BYTES_PER_ELEMENT},(_,i)=>i));
  const loads=Array.from(input.matchAll(/s\[(\d+)\]/g),m=>Number(m[1]));
  assert.deepEqual(loads,Array.from({length:bytes},(_,i)=>i));
  const names=['l','h'];
  assert.equal(halves.length,names.length);
  const parts=halves.flatMap((m,i)=>['low','high'].map(side=>({
    weight:'i32x4('+m[1]+')',x:'load('+names[i]+')',extend:'i16x8_extend_'+side+'_i8x16'
  })));
  assert.equal(parts.length*words,args.lanes);
  const build=parts.map(({weight,extend})=>{
    const ports=[extend+'('+weight+')','i16x8_splat(factor)'];
    return proof.coefficient.map(({slot})=>ports[slot]).reduce((a,b)=>'i16x8_mul('+a+', '+b+')');
  });
  const dots=parts.map(({x,extend},i)=>'i32x4_dot_i16x8(w['+i+'], '+extend+'('+x+'))');
  const sum=values=>values.length===1?values[0]:'i32x4_add('+sum(values.slice(0,values.length/2))+', '+sum(values.slice(values.length/2))+')';
  let source=input;
  function emit(re,text){
    assert.equal([...source.matchAll(re)].length,1,'Changed SIMD binding');
    source=source.replace(re,()=>text);
  }
  emit(/\(v128, v128, v128\)/g,'[v128; '+parts.length+']');
  emit(/\(\s*i32x4\(at\(0\)[^;]+?i16x8_splat\(factor\),\s*\)/g,'['+build.join(',\n                ')+']');
  emit(/&\(a, b, factor\), x/g,'w, x');
  emit(/let pair =[^}]*?total = i32x4_add\(total, i32x4_dot_i16x8\(words, factor\)\);/g,'total = i32x4_add(total, '+sum(dots)+');');
  emit(/const _: \(\) = \{/g,`const _: () = {
    assert!(super::SIGNS == ${magnitudes.length} && SUMS == ${args.groups} && COEFFICIENTS == ${args.lanes});
    assert!(1 + 2 * super::LOW as usize == ${args.factor});`);
  emit(/let magnitude = super::TABLES\[code\] as i32;/g,'let magnitude = super::TABLES[code] as i32;\n        assert!(magnitude <= '+magnitude+');');
  return {source,proof:{...proof,args,input:identity(input),grid:identity([...grid]),output:identity(source)}};
}
if(import.meta.main){
  const path=name=>join(process.argv[2],name);
  const {source,proof}=lower(readFileSync(path('simd.rs'),'utf8'),readFileSync(path('grid.bin')));
  assert.equal(readFileSync(path('packed.rs'),'utf8'),read('prism/products/packed.rs'));
  writeFileSync(path('simd.rs'),source);
  console.log(JSON.stringify(proof,null,2));
}
