// Factor a destination permutation through the addressing maps of its
// producer. A packed source byte can have many consumers, but all must
// demand the same source byte. Scale and bit selection are invariant.
import assert from 'node:assert/strict';

export function pullback(order,coordinates,difference){
  const n=order.length;
  assert(n&&coordinates.length&&coordinates.length%n===0);
  const range=Array.from(order.keys());
  assert.deepEqual(order.toSorted((a,b)=>a-b),range);
  const mask=xs=>xs.reduce((m,k)=>m|(1<<k),0);
  assert(n<=Uint32Array.BYTES_PER_ELEMENT*8);
  const fields=Object.keys(coordinates[0].address);
  assert(fields.length);
  const maps=new Map(fields.map(f=>[f,new Map()]));
  for(const [i,{address,invariant}] of coordinates.entries()){
    const source=coordinates[i-i%n+order[i%n]];
    assert.deepEqual(Object.keys(address),fields);
    assert.deepEqual(source.invariant,invariant);
    for(const [field,map] of maps){
      const dst=address[field],src=source.address[field];
      assert(Number.isSafeInteger(dst)&&dst>=0&&Number.isSafeInteger(src)&&src>=0);
      if(map.has(dst))assert.equal(map.get(dst),src);
      map.set(dst,src);
    }
  }
  const planes={};
  for(const [field,map] of maps){
    assert.equal(map.size%n,0);
    for(let base=0;base<map.size;base+=n){
      const actual=range.map(k=>map.get(base+k)-base);
      assert.equal(difference(mask(range),mask(actual)),0);
      assert.deepEqual(actual,order);
    }
    planes[field]=map.size/n;
  }
  return planes;
}
