// Partition each already authenticated complement of the routed intervals
// at operand boundaries, then at the transfer width of the verifier. The
// last stripe of each operand ends exactly at its own boundary.
import {equalKappa} from './simd.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import {address} from './admission.mjs';

function check(ok){if(!ok)throw Error('Invalid fixed operand index');}
export function fixedGeometry(plan,record,expected){
  const {width,root,catalog,shards}=record;
  check(root===expected.root&&catalog===expected.catalog&&Number.isSafeInteger(width)&&width>0&&
    Array.isArray(shards)&&shards.length===plan.shards.length);
  const stride=(root.length-'blake3:'.length)/2;
  check(isLabel(6,root));
  let count=0,bytes=0;
  const layouts=plan.shards.map(({parts},i)=>{
    const {header,groups}=shards[i];
    check(Array.isArray(groups)&&groups.length===parts.length&&Number.isSafeInteger(header)&&header>0&&
      parts[0]?.start===0&&groups[0]?.[0]===header);
    const segments=new Map();
    for(const [j,{start,end}] of parts.entries()){
      check(Array.isArray(groups[j]));
      let at=start;
      for(const length of groups[j]){
        check(Number.isSafeInteger(length)&&length>0&&length<=end-at);
        segments.set(at,{start:at,end:at+length,first:count});
        count+=Math.ceil(length/width);
        at+=length;
        bytes+=length;
      }
      check(at===end);
    }
    return {header,segments};
  });
  check(Number.isSafeInteger(count*stride)&&Number.isSafeInteger(bytes));
  return {layouts,count,stride,bytes,width};
}

// The index has an independently pinned address. A matching checkpoint
// label or a previous process's file stamp cannot attest to this copy.
export function bindFixed(plan,expected,provider,hash,budget){
  const {load}=provider;
  const record=structuredClone(provider.record);
  check(address(record)===expected.fixed);
  const geometry=fixedGeometry(plan,record,expected);
  const {count,stride}=geometry;
  const size=count*stride;
  if(size+Math.max(size,count)>budget)throw Error('Insufficient fixed index capacity');
  // The load and the private copy coexist during admission. No mutable
  // source view remains attached to the private evidence.
  const source=load();
  check(source instanceof Uint8Array&&source.length===size);
  const values=new Uint8Array(source);
  hash.begin();
  hash.update(values);
  check(equalKappa(hash.finish(),record.digest));
  const seen=new Uint8Array(count);
  function leaf(index){
    check(Number.isSafeInteger(index)&&index>=0&&index<count);
    let label='blake3:';
    for(let p=index*stride;p<(index+1)*stride;p++)label+=values[p].toString(16).padStart(2,'0');
    return label;
  }
  return {...geometry,leaf,seen,size};
}
