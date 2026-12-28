// Produce an offline release artifact. Both the original complement digest
// and every independently consumable leaf cover the very same byte stream.
import assert from 'node:assert/strict';
import {readSync,openSync,closeSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {extentPlan} from '../src/prism/extents.mjs';
import {fixedGeometry} from '../src/prism/fixed.mjs';
import {createVerifier} from '../src/prism/payload.mjs';
import {address} from '../src/prism/admission.mjs';
import artifact from '../prism/verifier.json' with {type:'json'};

export async function compileFixed(plan,expected,sizes,read){
  const record={root:expected.root,catalog:expected.catalog,width:artifact.width,shards:sizes};
  const {layouts,stride,count,width,bytes}=fixedGeometry(plan,record,expected);
  const chunk=new Uint8Array(width),values=Buffer.alloc(count*stride);
  const aggregate=await createVerifier(),leaf=await createVerifier();
  let offset=0;
  for(const [i,{segments}] of layouts.entries()){
    aggregate.begin();
    for(const {start,end,first} of segments.values()){
      assert.equal(offset,first*stride);
      for(let at=start;at<end;at+=width){
        const input=chunk.subarray(0,Math.min(end-at,width));
        assert.equal(read(i,at,input),input.length,'Short operand read');
        aggregate.update(input);
        leaf.begin();
        leaf.update(input);
        const label=Buffer.from(leaf.finish().split(':')[1],'hex');
        assert.equal(label.length,stride);
        offset+=label.copy(values,offset);
      }
    }
    assert.equal(aggregate.finish(),plan.shards[i].fixed,'Unverified fixed complement');
  }
  assert.equal(offset,values.length);
  leaf.begin();
  leaf.update(values);
  record.digest=leaf.finish();
  return {record,values,bytes};
}

if(import.meta.main){
  const [build,out]=process.argv.slice(2);
  const {importTrunk}=await import('./import-trunk.mjs');
  const {product}=await import('../src/prism/qwen.mjs');
  const {filenames}=await import('./probe-browser.mjs');
  const {default:manifest}=await import('../prism/qwen.json',{with:{type:'json'}});
  const {default:catalog}=await import('../prism/experts.json',{with:{type:'json'}});
  const {default:profile}=await import('../prism/trunk.json',{with:{type:'json'}});
  const {report,spec}=await importTrunk(build);
  assert.deepEqual(report,profile);
  const expected={root:product.root,catalog:product.catalog,count:manifest.geometry.expert_count};
  const plan=extentPlan(product.shards.map(s=>s.bytes),catalog,expected);
  const sizes=plan.shards.map(({parts},i)=>{
    const operands=spec.operands.filter(w=>w.source===product.shards[i].sha256);
    const header=operands[0].offset;
    const groups=parts.map(({start,end})=>[
      ...(start===0?[header]:[]),
      ...operands.filter(w=>w.offset>=start&&w.offset+w.bytes<=end).map(w=>w.bytes)
    ]);
    return {header,groups};
  });
  const handles=[];
  try{
    for(const path of filenames)handles.push(openSync(path,'r'));
    const {record,values,bytes}=await compileFixed(plan,expected,sizes,
      (i,at,target)=>readSync(handles[i],target,0,target.length,at));
    writeFileSync(join(out,'fixed.bin'),values,{flag:'wx'});
    writeFileSync(join(out,'fixed.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'});
    writeFileSync(join(out,'fixed-root.json'),JSON.stringify({fixed:address(record)})+'\n',{flag:'wx'});
    console.log({bytes,ledger:values.length,fixed:address(record)});
  }finally{handles.forEach(fd=>closeSync(fd));}
}
