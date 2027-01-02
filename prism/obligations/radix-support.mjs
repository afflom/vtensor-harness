// The image of writes is sufficient for the ordered fold. It includes
// destinations whose contributions cancel. It never authorizes omission
// of a producer or a validation.
import assert from 'node:assert/strict';
import {support,lowerSupport} from './support.mjs';
import {evaluator} from './evaluate.mjs';
import {identity} from '../../src/prism/intent.mjs';

const op=(result,...args)=>({args,result,pure:true});
export function image({cells,ratio,width,word,exponent}){
  for(const n of [cells,ratio,width,word,exponent])assert(Number.isSafeInteger(n)&&n>0);
  assert.equal(width*ratio,word);
  assert.equal(cells%ratio,0);
  assert.equal(Math.floor(2*exponent/width)+1,cells);
  const field=[Uint8Array,Uint16Array,Uint32Array,BigUint64Array]
    .map(t=>t.BYTES_PER_ELEMENT*8).find(bits=>bits>=cells);
  assert(field,'No admitted single word can represent this image');
  const write=support({
    inputs:{prior:'membership',coordinate:'index'},
    operators:{singleton:op('membership','index'),union:op('membership','membership','membership')},
    expressions:{bit:['singleton','coordinate'],marked:['union','prior','bit']},
    roots:['marked']
  });
  const visit=support({
    inputs:{active:'membership',stride:'radix'},
    operators:{least:op('index','membership'),remaining:op('membership','membership'),
      quotient:op('bin','index','radix'),residue:op('ordinal','index','radix')},
    expressions:{index:['least','active'],bin:['quotient','index','stride'],
      ordinal:['residue','index','stride'],tail:['remaining','active']},
    roots:['index','bin','ordinal','tail']
  });
  const bit=i=>1n<<BigInt(i);
  const mark=evaluator(write,{singleton:bit,union:(a,b)=>a|b});
  const next=evaluator(visit,{least:m=>(m&-m).toString(2).length-1,remaining:m=>m&(m-1n),
    quotient:(a,b)=>Math.floor(a/b),residue:(a,b)=>a%b});
  function enumerate(indices){
    let active=0n;
    for(const i of indices){
      assert(Number.isSafeInteger(i)&&i>=0&&i<cells);
      [active]=mark(active,i);
    }
    const result=[];
    while(active){
      const [index,bin,ordinal,tail]=next(active,ratio);
      assert.equal(active^tail,bit(index));
      assert.equal(bin*ratio+ordinal,index);
      result.push({index,bin,ordinal});
      active=tail;
    }
    return result;
  }
  const type='u'+field;
  const put=lowerSupport(write,['active','coordinate'],{
    singleton:i=>'1'+type+' << '+i,union:(a,b)=>a+' | '+b
  });
  const take=lowerSupport(visit,['active','RATIO'],{
    least:m=>m+'.trailing_zeros() as usize',remaining:m=>m+' & ('+m+' - 1)',
    quotient:(a,b)=>a+' / '+b,residue:(a,b)=>a+' % '+b
  });
  const key=identity({field,cells,ratio,width,word,exponent,write:write.key,visit:visit.key});
  return {key,type,put,take,enumerate};
}
