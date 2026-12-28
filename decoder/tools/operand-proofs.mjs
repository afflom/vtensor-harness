// Build the authorization inventory from independently observed numerical
// programs and the released codec definitions. This file is not a runtime
// mechanism for admitting user-supplied code.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {link} from '../src/prism/operand-link.mjs';
import {record} from './lowering-record.mjs';
import {gridPlan} from './derive-grid.mjs';
import {resolveLayout} from '../src/prism/grouped-layout.mjs';

export function proofs(){
  const read=name=>JSON.parse(readFileSync('prism/'+name+'.json'));
  const lowering=read('lowering');
  assert.deepEqual(record('dist'),lowering);
  const tags=Object.fromEntries([...readFileSync('prism/products/encoded-graph.rs','utf8')
    .matchAll(/^const (\w+): i32 = (\d+);$/gm)].map(([,k,v])=>[k,Number(v)]));
  const formats={};
  const add=(key,lanes,bytes,layout)=>{
    const tag=tags[key];
    assert.ok(Number.isSafeInteger(tag)&&!formats[tag]);
    formats[tag]={lanes,bytes,key:identity({lanes,bytes,layout,endian:'little',order:'contiguous rows'})};
  };
  add('F32',1,Float32Array.BYTES_PER_ELEMENT,'binary32');
  add('BF16',1,Uint16Array.BYTES_PER_ELEMENT,'bfloat16');
  const codes=32; // GGML Q8_0 block
  add('Q8',codes,Uint16Array.BYTES_PER_ELEMENT+codes,'binary16 scale, signed bytes');
  for(const [codec,kind] of [['Q4_K','AffineFour'],['Q5_K','AffineFive'],['Q6_K','SignedSix']]){
    const plan=resolveLayout(kind);
    const {address,...physical}=plan;
    add(codec,plan.width*plan.stripes.length,plan.bytes,identity(physical));
  }
  const grid=gridPlan();
  for(const [codec,kind] of [['IQ3_S','Explicit'],['IQ3_XXS','Indexed']]){
    const {domain,layout,bytes}=grid.programs[kind];
    add(codec,domain.lanes,bytes,identity({layout,alphabet:grid.address}));
  }
  assert.equal(Object.keys(tags).length,Object.keys(formats).length);
  const images={},views={};
  const format=identity(formats);
  views[format]=formats;
  for(const [kind,evidence] of [['compiled','planes'],['oriented','orientation'],['grouped','grouped']]){
    const bytes=readFileSync('dist/'+kind+'-graph.wasm'),program=kappa(bytes);
    const proof=read(evidence+'-trunk');
    assert.equal(lowering.binaries[kind],program);
    assert.deepEqual(proof,{...read('planes-trunk'),wasm:program});
    const {image,prefix}=link(bytes);
    const api=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
    const linked=new WebAssembly.Instance(new WebAssembly.Module(image),{p:{m:api.memory}}).exports;
    const heap=api.__heap_base.value;
    assert.equal(linked.__heap_base.value,heap);
    assert.equal(api.memory.buffer.byteLength,prefix);
    assert.ok(heap<=prefix);
    for(const [tag,{lanes,bytes}] of Object.entries(formats)){
      for(const impl of [api,linked]){
        assert.equal(impl.row_bytes(+tag,lanes),bytes);
        assert.equal(impl.row_bytes(+tag,lanes+lanes),bytes+bytes);
        if(lanes>1)assert.equal(impl.row_bytes(+tag,lanes-1),0);
      }
    }
    images[program]={program,image:kappa(image),prefix,heap,evidence:identity(proof),format};
  }
  // The signed layout describes the coefficient block, independently
  // of the projection implementation and its activation packet.
  const coverage=read('rank-coverage'),witness=read('rank-projection');
  assert.equal(coverage.reference,lowering.binaries.compiled);
  assert.equal(coverage.driver,kappa(readFileSync('tools/verify-ranked.mjs')));
  assert.equal(coverage.program,witness.guests[1].guest);
  assert.notEqual(coverage.program,coverage.peer);
  const signed={},layouts={};
  for(const [name,program] of [['ranked',coverage.program],['ranked-grouped',coverage.peer]]){
    const bytes=readFileSync('dist/'+name+'-graph.wasm');
    assert.equal(kappa(bytes),program);
    const {image,prefix}=link(bytes);
    const api=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
    const heap=api.__heap_base.value;
    const linked=new WebAssembly.Instance(new WebAssembly.Module(image),{p:{m:api.memory}}).exports;
    assert.equal(linked.__heap_base.value,heap);
    assert.ok(heap<=prefix);
    const admitted=[];
    for(const [tag,view] of Object.entries(formats)){
      const {lanes,key}=view;
      const stride=api.rank_stride(+tag,lanes);
      for(const impl of [api,linked]){
        assert.equal(impl.row_bytes(+tag,lanes),view.bytes);
        assert.equal(impl.rank_stride(+tag,lanes),stride);
        assert.equal(impl.rank_stride(+tag,lanes+lanes),stride+stride);
      }
      if(!stride)continue;
      admitted.push([tag,view]);
      const layout={source:key,lanes,stride,alignment:Float32Array.BYTES_PER_ELEMENT,
        definition:kappa(readFileSync('prism/products/symbols.rs')),alphabet:grid.address};
      if(signed[tag])assert.deepEqual(signed[tag],layout);
      signed[tag]=layout;
    }
    assert.equal(coverage.definitions,identity(admitted));
    assert.ok(admitted.length&&coverage.records.every(r=>signed[r.format]));
    const prepared=identity(signed);
    layouts[prepared]=signed;
    images[program]={program,image:kappa(image),prefix,heap,format,prepared,
      evidence:identity({program,coverage:identity(coverage),witness:identity(witness),prepared})};
  }
  return {views,images,layouts};
}
export function source(){
  return '// Generated by tools/operand-proofs.mjs. Included in the runtime identity.\n'+
    'function freeze(x){\n  if(x&&typeof x==="object"){\n    for(const y of Object.values(x))freeze(y);\n    Object.freeze(x);\n  }\n  return x;\n}\n'+
    'export const operands=freeze('+JSON.stringify(proofs(),null,2)+');\n';
}
if(import.meta.main)process.stdout.write(source());
