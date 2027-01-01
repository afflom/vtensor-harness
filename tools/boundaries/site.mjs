// Partition the loader's untyped read by the same rewritten tensor
// boundaries the verified index uses. Typed page resolution is unchanged.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {lower as parent} from '../placement/site.mjs';

export function extent(spans,start,size,requested){
  let lo=0,hi=spans.length;
  while(lo<hi){
    const mid=lo+Math.floor((hi-lo)/2);
    if(spans[mid].end<=start)lo=mid+1;
    else hi=mid;
  }
  const span=spans[lo];
  if(!span||start<span.start)return {lower:lo?spans[lo-1].end:0,upper:span?.start??size};
  if(span.leaf)throw Error('Untyped expert read');
  // Retain an adjacent tensor only when its entire representation fits
  // the loader's disclosed request. Crossing a leaf requires a typed read.
  let upper=span.end;
  for(let i=lo+1;i<spans.length;i++){
    const next=spans[i];
    if(next.start!==upper||next.leaf||next.end-start>requested)break;
    upper=next.end;
  }
  return {lower:span.start,upper};
}

export function bind(source){
  function change(key,value){
    assert.equal(source.split(key).length,2,String(key));
    source=source.replace(key,()=>value);
  }
  change('      if (!entry) continue;\n      const start = header.dataStart + t.offset;',
    '      const start = header.dataStart + t.offset;');
  change('end - start !== entry.bytes','!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= start || (entry && end - start !== entry.bytes)');
  change('async function fixedExtent(blob, start, plan) {','async function fixedExtent(blob, start, plan, requested) {');
  change('await fixedExtent(blob, offset, pages);','await fixedExtent(blob, offset, pages, size2);');
  change(/    for \(const span of await resolve\(blob\)\) \{[\s\S]*?\n    \}/,
    '    return ('+extent.toString()+')(await resolve(blob), start, blob.size, requested);');
  return source;
}
export async function lower(){
  const {compiled,...binding}=await parent();
  const reader=compiled['weight-reader']=bind(compiled['weight-reader']);
  return {compiled,...binding,modules:{...binding.modules,'weight-reader':identity(reader)},
    domain:identity(extent.toString())};
}
if(import.meta.main){
  const root=resolve(process.argv[2]);
  const previous=JSON.parse(readFileSync(join(root,'placement.json')));
  const {compiled,...binding}=await lower();
  for(const path of ['overlay','.build/ui/apps/chat']){
    const file=join(root,'examples/main',path,'src/lib/wllama/weight-reader.mjs');
    assert.equal(identity(readFileSync(file,'utf8')),previous.modules['weight-reader']);
    writeFileSync(file+'.next',compiled['weight-reader'],{flag:'wx'});
    renameSync(file+'.next',file);
  }
  writeFileSync(join(root,'boundaries.json'),JSON.stringify(binding));
}
