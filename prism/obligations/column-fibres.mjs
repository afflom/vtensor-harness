// The coefficient row is free. Two nonzero columns induce proportional
// integer forms for every row exactly when their cross products agree.
// A column scale and the ordered float accumulator stay outside this law.
import assert from 'node:assert/strict';
import {support} from './support.mjs';
import {evaluator} from './evaluate.mjs';

export function fibres(domain){
  const {input,bits}=domain;
  assert(Number.isSafeInteger(input)&&input>0);
  assert(Number.isSafeInteger(bits)&&bits>0&&bits<=32);
  assert((BigInt(input)**2n).toString(2).length<bits);
  const value='signed',test='truth';
  const op=(args,result)=>({args,result,pure:true});
  return support({
    inputs:{x:value,y:value,p:value,q:value},
    operators:{neg:op([value],value),mul:op([value,value],value),eq:op([value,value],test)},
    expressions:{negative:['neg','y'],left:['mul','x','q'],right:['mul','y','p'],
      same:['eq','x','y'],reverse:['eq','x','negative'],collinear:['eq','left','right']},
    roots:['same','reverse','collinear']
  });
}

// Independent consumers keep their input position and sign. A match
// does not confer authority to omit a scale check or a source proof.
export function relation(domain){
  const evaluate=evaluator(fibres(domain),{neg:x=>-x,mul:(x,y)=>x*y,eq:(x,y)=>x===y});
  return (a,b)=>{
    assert(a.length===b.length&&a.length>0&&a.length<=domain.width);
    for(const xs of [a,b])for(const x of xs)assert(Number.isSafeInteger(x)&&x>=-domain.input&&x<domain.input);
    const k=a.findIndex(x=>x!==0);
    if(k<0)return 'zero';
    if(!b[k])return 'independent';
    let same=true,reverse=true;
    for(let i=0;i<a.length;i++){
      const [equal,negative,line]=evaluate(a[i],b[i],a[k],b[k]);
      if(!line)return 'independent';
      same&&=equal;
      reverse&&=negative;
    }
    return same?'equal':reverse?'opposite':'proportional';
  };
}
