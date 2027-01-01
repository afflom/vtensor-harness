// Move a permutation from each activation to its immutable coefficient
// producer. Entries name activation coordinates in decoded weight order.
// Only reductions with a separately established exact integer law qualify.
import assert from 'node:assert/strict';
import {support} from './support.mjs';
import {evaluator} from './evaluate.mjs';

export function transpose(reads,byte,field,difference){
  assert(byte===Uint8Array.BYTES_PER_ELEMENT*8&&Number.isSafeInteger(field)&&field>0&&byte===field*2);
  const n=reads[0].length;
  assert(n>0&&n%2===0&&reads.length===2&&reads.every(r=>r.length===n));
  const count=n*reads.length;
  const inverse=Array(count);
  for(const [plane,indices] of reads.entries())for(const [i,x] of indices.entries()){
    assert(Number.isSafeInteger(x)&&x>=0&&x<count&&inverse[x]===undefined);
    inverse[x]=i*reads.length+plane;
  }
  // The transpose must factor into a byte selection and one common
  // within-word exchange. Fail closed for a different packing law.
  const target=Array.from(inverse,(_,j)=>inverse[(j%reads.length)*n+Math.floor(j/reads.length)]);
  const groups=byte*2/field,bytes=[],maps=[];
  for(let offset=0;offset<count;offset+=groups){
    const ids=target.slice(offset,offset+groups);
    const source=[...new Set(ids.map(id=>Math.floor(id/reads.length)))];
    assert.equal(source.length,2);
    bytes.push(...source);
    maps.push(ids.map(id=>source.indexOf(Math.floor(id/reads.length))*reads.length+id%reads.length));
  }
  assert.equal(new Set(bytes).size,n);
  const [permutation]=maps;
  let shift,lower=0,upper=0;
  const mask=2**field-1;
  for(const [i,j] of permutation.entries()){
    assert.equal(permutation[j],i);
    if(j<=i)continue;
    shift??=(j-i)*field;
    assert.equal(shift,(j-i)*field);
    lower+=mask*2**(i*field);
    upper+=mask*2**(j*field);
  }
  assert(shift>0&&byte*2<=32);
  assert.equal(difference(lower,upper),lower);
  assert.equal(lower*2**shift,upper);
  const binary={args:['word','word'],result:'word',pure:true};
  const unary={args:['word'],result:'word',pure:true};
  const program=support({
    inputs:{x:'word'},operators:{right:unary,left:unary,select:unary,xor:binary},
    expressions:{high:['right','x'],delta:['xor','x','high'],bits:['select','delta'],
      lifted:['left','bits'],low:['xor','x','bits'],result:['xor','low','lifted']},roots:['result']
  });
  const run=evaluator(program,{right:x=>x>>>shift,left:x=>x<<shift,select:x=>x&lower,xor:(x,y)=>x^y});
  // The independently inferred coordinates check both the common exchange
  // and its ordered placement in every word, including all sign bits.
  for(const [w,map] of maps.entries()){
    assert.deepEqual(map,permutation);
    for(const [j,k] of map.entries())
      assert.equal(target[w*groups+j],bytes[w*2+Math.floor(k/reads.length)]*reads.length+k%reads.length);
  }
  const cases=2**(byte*2);
  for(let x=0;x<cases;x++){
    const expected=permutation.reduce((v,id,j)=>v+((x>>>(field*id))&mask)*2**(field*j),0);
    assert.equal(run(x)[0],expected);
  }
  return {program,layout:{key:program.key,reads,target,bytes,field,shift,lower,permutation,cases}};
}
