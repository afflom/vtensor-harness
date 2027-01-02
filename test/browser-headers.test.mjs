import test from 'node:test';
import assert from 'node:assert/strict';
import {headers} from '../prism/obligations/headers.mjs';
import {headerDomain} from '../src/prism/header-domain.mjs';
import {compare,numerical,settle} from '../tools/headers/settle.mjs';
import {read,decide,rows} from '../tools/headers/verify.mjs';
import layout from '../prism/cover/layout.json' with {type:'json'};

function fixture(){
  const {binding,coordinate}=headers();
  const grant={...binding,original:[{size:12,header:4,alignment:2}]};
  const domain=headerDomain(grant,Function('return '+coordinate)(),data=>{
    assert.equal(data.length,4);
    return {dataStart:data[0],alignment:data[1]};
  });
  const source=new Blob([Uint8Array.of(4,2),new Uint8Array(10)]);
  const snapshot={...grant,open:async()=>[source]};
  return {source,domain,snapshot};
}
test('source headers require the complete proof, same authority and position',async()=>{
  const {domain,source,snapshot}=fixture();
  assert.deepEqual(await domain.source(source,snapshot,0),{dataStart:4,alignment:2});
  for(const key of ['root','catalog','segmentProof'])await assert.rejects(domain.source(source,{...snapshot,[key]:null},0));
  await assert.rejects(domain.source(source,snapshot,1));
  await assert.rejects(domain.source(structuredClone(source),snapshot,0));
  for(const prefix of [[2,2],[4,4]]){
    const file=new Blob([Uint8Array.from(prefix),new Uint8Array(10)]);
    await assert.rejects(domain.source(file,{...snapshot,open:async()=>[file]},0));
  }
  const bad=structuredClone(layout);
  bad.original[0].header++;
  assert.throws(()=>headers(bad));
});
test('writer ranges and immutable index views belong to their exact file objects',async()=>{
  const {source,domain}=fixture();
  const bytes=Uint8Array.of(4,2,0,0);
  const merged=domain.join(bytes,[source]);
  await domain.acquire(merged);
  await assert.rejects(domain.acquire(structuredClone(merged)));
  const file=new File([merged],'part.gguf');
  const group=[{name:'a',offset:3},{name:'b',offset:5}];
  domain.publish(file,bytes,group,3);
  group[1].offset=6;
  assert.deepEqual(domain.index(file),{dataStart:4,tensors:[{name:'a',offset:0},{name:'b',offset:2}]});
  assert.throws(()=>{domain.index(file).tensors[0].offset=1;});
  for(const copy of [new File([file],file.name),new File([file],'renamed'),structuredClone(file)])
    assert.throws(()=>domain.index(copy));
  assert.throws(()=>domain.publish(file,bytes,group,3));
  for(const offset of [2,3,15,NaN,4.5]){
    assert.throws(()=>domain.publish(new Blob([file]),bytes,[group[0],{offset,name:'b'}],3));
  }
});
const dir='prism/headers';
test('Prism replay binds the offline answer, reconstruction and numerical lifetimes',async()=>{
  await settle(dir);
  const [binding,oracle,gap,damage,prefill,lifecycle]=['binding','headers','gap','damage','prefill','lifecycle'].map(k=>read(dir,k));
  oracle.observations.candidate.output[0].digest='';
  assert.throws(()=>compare(oracle,binding));
  prefill.counters.transportColumns++;
  assert.throws(()=>numerical(binding,gap,damage,prefill,lifecycle));
  const first=rows(dir,'first'),reverse=rows(dir,'reverse');
  for(const row of [...first,...reverse])if(row.arm==='candidate')row.wallMs+=Math.max(...first.concat(reverse).map(r=>r.wallMs));
  assert.equal(decide(first,reverse).gate.eligible,false);
});
