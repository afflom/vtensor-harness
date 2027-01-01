import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import admitted from '../../prism/quotient/binding.json' with {type:'json'};
import binding from '../../prism/dispatch/binding.json' with {type:'json'};
import {extract} from '../dispatch/lower.mjs';
import {coordinates} from '../interleave/lower.mjs';
import {replace} from '../ready/lower.mjs';
import {derive,solve} from './domain.mjs';

const reference=readFileSync(new URL('../../pages/activations/src/lib.rs',import.meta.url),'utf8');
const law=text=>text.slice(text.indexOf('unsafe fn visit<'),text.indexOf('type Activation = linear::GroupedQ8Block;'));
const read=(name)=>readFileSync(name,'utf8');
export function compile(emission){
  const program=law(reference);
  const stages=['prepare','apply','finish'];
  const laws=Object.fromEntries(stages.map(operation=>[operation,identity({program,operation,kernel:binding.input.kernel})]));
  const relation=derive(laws,emission);
  const {rows,columns}=binding.input;
  const align=coordinates().bytes;
  assert.equal(columns,align);
  const placement=solve(relation.scope,{rows,columns,align,
    pointer:Uint32Array.BYTES_PER_ELEMENT,scalar:Float32Array.BYTES_PER_ELEMENT});
  return {laws,relation,placement};
}

// Instantiate the admitted visit, changing only the private array extent.
// Non-grid programs keep their own visit. No generated arithmetic.
export function specialize(source,width){
  assert.equal(law(source),law(reference));
  const extent='size_of::<core::arch::wasm32::v128>() / size_of::<i8>()';
  let s=replace(source,'unsafe fn visit<A: Copy + Default, W>','unsafe fn visit<A: Copy + Default, W, const WIDTH: usize>');
  s=replace(s,'    const WIDTH: usize = '+extent+';\n','');
  s=replace(s,'($name:ident, $width:expr, $bytes:expr,','($span:expr, $name:ident, $width:expr, $bytes:expr,');
  s=replace(s,'            visit(\n','            visit::<_, _, { $span }>(\n');
  const counts=[];
  s=s.replace(/program!\(\s*([\w$]+),\s*([^,]+),\s*([^,]+),([^]*?)\n( *)\);/g,(body,id,n,bytes,op)=>{
    const grid=bytes==='rows::Grid::$kind.bytes()';
    if(grid){
      assert.equal(n,'rows::LANES');
      assert(op.includes('sum: &mut f32')&&op.includes('rows::Grid::$kind.normalize(sum)'));
    }
    counts.push(grid);
    return body.replace('program!(', 'program!('+(grid?width:extent)+',');
  });
  assert.equal(counts.length,source.split('program!(').length-1);
  assert.equal(counts.filter(Boolean).length,source.split('rows::Grid::$kind.normalize(sum)').length-1);
  assert(counts.some(Boolean));
  return s;
}
export function lower(c,rust,emission){
  assert.equal(identity(c),binding.original);
  assert.equal(identity(rust),admitted.source[2]);
  const input=extract(c);
  assert.deepEqual(input,binding.input);
  const plan=compile(emission);
  const {width,heights,layout}=plan.placement;
  const {workers,reads}=plan.relation.scope;
  const [shared]=reads;
  assert.deepEqual(workers,[0]);
  assert.deepEqual(shared.sharedOver,[1]);
  const guard=c.match(/else if \(([^)]+)\) \{\s*prism_quoted_tile/)[1];
  const start=c.indexOf('static void ggml_compute_forward_mul_mat_id_one_chunk(');
  const kernel=c.slice(start,c.indexOf('static void ggml_compute_forward_mul_mat_id_scale(',start));
  // The same column domain governs pointer acquisition and the visit.
  // Only the first strip can publish a rank. Subsequent strips keep the admitted view rule.
  const shape='        static const size_t prism_rows_per_view[] = {' +heights.join(',')+'};\n'+
    '        if (ir1_end<=ir1_start || ir0_end<=ir0_start) return;\n'+
    '        const int64_t span = ('+guard+') ? MIN(ir1_end-ir1_start,'+width+') : blck_1;\n'+
    '        const int64_t height = ('+guard+') ? prism_rows_per_view[span-1] : blck_0;\n';
  const begin=kernel.indexOf('        const void * inputs[blck_1];');
  const body=kernel.slice(begin,kernel.indexOf('        return;',begin));
  assert(body.includes('col!=0')&&body.includes('memory_order_release'));
  const replacement=shape+body.replaceAll('blck_1','span').replaceAll('blck_0','height');
  let target=replace(c,kernel,replace(kernel,body,replacement));
  const owner='        const int64_t dr0 = (nr0 + nchunk0 - 1) / nchunk0;';
  const lease=guard.replaceAll('type==','src0->type==');
  target=replace(target,owner,'        if (paged && ('+lease+')) nchunk'+shared.sharedOver[0]+' = 1;\n'+owner);
  const rows=specialize(rust,width);
  assert(heights.every(n=>n<=layout.rows));
  return {target,rows,proof:{plan,host:binding.original,source:identity(rust),dispatcher:identity(target),rows:identity(rows)}};
}
if(import.meta.main){
  const [src,out,dir]=process.argv.slice(2);
  const file=join(dir,'lib.rs');
  const emission=JSON.parse(read(join(dir,'../../../results/emission.json')));
  const {target,rows,proof}=lower(read(src),read(file),emission);
  writeFileSync(out,target,{flag:'wx'});
  writeFileSync(file,rows);
  console.log(JSON.stringify(proof,null,2));
}
