// Independent byte and coverage check. Recompute storage directly from
// the wasm32 arrays, without reusing any storage compiler instructions.
import assert from 'node:assert/strict';
import {coordinates} from '../interleave/lower.mjs';
import binding from '../../prism/dispatch/binding.json' with {type:'json'};

export function check({layout,grant,width,heights}){
  const {bytes:align}=coordinates();
  const {rows,columns}=binding.input;
  const ptr=Uint32Array.BYTES_PER_ELEMENT,scalar=Float32Array.BYTES_PER_ELEMENT;
  assert.deepEqual(layout,{rows,columns,align,pointer:ptr,scalar});
  const array=(count,size)=>Math.ceil(count*size/align)*align;
  const stack=(live,pitch,privateWidth)=>array(live,ptr)*2+
    array(live*pitch,scalar)+array(privateWidth,scalar);
  const limit=stack(columns,rows,columns);
  assert.deepEqual(grant,{bytes:limit,area:columns*rows});
  assert(Number.isSafeInteger(width)&&width>0&&width===heights.length);
  assert(stack(width+1,1,width+1)>limit||(width+1)>grant.area);
  let peak=0,verification=0;
  for(const [i,h] of heights.entries()){
    const n=i+1;
    assert(Number.isSafeInteger(h)&&h>0&&h<=rows);
    assert(h===rows||stack(n,h+1,width)>limit||n*(h+1)>grant.area);
    peak=Math.max(peak,stack(n,h,width));
    verification=Math.max(verification,n*h*scalar);
    // The last row and column intervals are possibly shorter. Validate
    // every tail, inclusive of a complete tile and an empty remainder.
    for(let r=0;r<=rows;r++)for(let c=0;c<=n;c++){
      const seen=new Set();
      for(let a=0;a<r;a+=h)for(let j=0;j<c;j++)
        for(let k=a;k<Math.min(a+h,r);k++)seen.add(j*r+k);
      assert.equal(seen.size,r*c);
    }
  }
  assert(peak<=limit&&verification<=scalar*columns*rows);
  return {peak,verification,limit,verificationLimit:scalar*columns*rows};
}
