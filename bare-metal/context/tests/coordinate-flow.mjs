// Independent reconstruction from admitted domains and actual allocations.
// The codomain sets the value width. The domain sets the record count.
import assert from 'node:assert/strict';

export function realization(text,law,pages,guest){
  const {wordBits,carriers}=law;
  const widths=[];
  for(let w=8;w<=wordBits;w*=2)widths.push(w);
  assert.deepEqual(carriers,widths);
  assert.equal(widths.at(-1),wordBits);
  assert.deepEqual(law,{wordBits,carriers,domain:'finite partial function',absence:'zero',
    present:'successor',resolution:'least sufficient unsigned carrier',lifetime:'activation',
    access:['forward','live','published inverse'],
    bindings:[['slot','pages','capacity','pages'],['pages','capacity','pages',0]]});
  const read=pattern=>{
    const matches=[...text.matchAll(pattern)];
    assert.equal(matches.length,1);
    const values=matches[0].slice(1).map(Number);
    assert(values.every(Number.isSafeInteger));
    return values;
  };
  const [count,capacity,...sizes]=read(/^COORDINATES domain (\d+) codomain (\d+) forward_bytes (\d+) inverse_bytes (\d+)$/gm);
  assert.equal(count,pages);
  assert(capacity<=count);
  const addresses=guest?read(/^COORDINATE_OWNERS forward (\d+) inverse (\d+)$/gm):null;
  const columns=[count,capacity].map((extent,i)=>{
    const bound=i===0?capacity:count;
    const bits=bound?widths.find(w=>BigInt(bound)<(1n<<BigInt(w))):0;
    const bytes=extent*(bits/8);
    assert(Number.isSafeInteger(bytes));
    assert.equal(bytes,sizes[i]);
    if(addresses)assert.equal(Boolean(addresses[i]),Boolean(bytes));
    return {extent,bound,bytes,...addresses&&{address:addresses[i]}};
  });
  if(addresses&&sizes.every(Boolean)){
    const [a,b]=addresses;
    assert(a+sizes[0]<=b||b+sizes[1]<=a,'overlapping relation extents');
  }
  return columns;
}
