// Signed dictionary values occupy a coset of an integer lattice. The
// activation already carries the linear functional at the constant basis.
import assert from 'node:assert/strict';
import {support} from './support.mjs';

export function lattice(magnitudes,{activation,groups,lanes,factor},{bits,bytes,words,sums}){
  const values=[...new Set(magnitudes)];
  assert(values.length&&values.every(n=>Number.isSafeInteger(n)&&n>=0));
  const origin=Math.max(...values);
  const gcd=(a,b)=>b===0?a:gcd(b,a%b);
  const step=values.reduce((d,x)=>gcd(gcd(d,origin+x),origin-x),0);
  assert(step>0);
  const rank=w=>(w+origin)/step;
  const top=rank(origin);
  const [lo,hi]=activation,absolute=Math.max(-lo,hi);
  const check=(bound,width)=>{
    assert(Number.isSafeInteger(bound)&&bound>=0&&bound<2**(width-1),'unrepresentable intermediate');
    return bound;
  };
  assert([groups,lanes,factor,bits,bytes,words,sums].every(n=>Number.isSafeInteger(n)&&n>0));
  assert(Number.isSafeInteger(lo)&&Number.isSafeInteger(hi)&&lo<0&&hi>=0);
  assert(lo>=-(2**(bits/bytes-1))&&hi<2**(bits/bytes-1));
  assert.equal(bytes/words,2);
  assert.equal(words/sums,2);
  assert.equal(lanes%bytes,0);
  const volume=groups*lanes*factor*absolute;
  const bounds={
    code:check(top,bits/bytes),
    pair:check(top*absolute*bytes/words,bits/words),
    combined:check(top*absolute*lanes/words,bits/words),
    activation:check(bytes*absolute,bits/words),
    partial:check(lanes*absolute*factor,bits/sums),
    origin:check(origin*volume,bits/sums),
    scaled:check(step*top*volume,bits/sums),
    // A conservative triangle bound also covers partial folds.
    difference:check((step*top+origin)*volume,bits/sums)
  };
  for(const m of values)for(const w of [m,-m]){
    const q=rank(w);
    assert(Number.isInteger(q)&&q>=0&&q<=top&&q*step-origin===w);
  }
  return {origin,step,top,bounds};
}

// Keep column and row dependencies distinct. Only the group factor
// binds the activation summary to the coefficient row.
export function contribution(parts){
  assert(Number.isSafeInteger(parts)&&parts>0);
  const inputs={factor:'scale'},expressions={};
  const op=(result,...args)=>({result,args,pure:true});
  const operators={dot:op('words','codes','rank'),add:op('words','words','words'),
    widen:op('wide','sum'),plus:op('wide','wide','wide'),scale:op('wide','wide','scale'),
    weight:op('lanes','words','scale')};
  let product,correction;
  for(let i=0;i<parts;i++){
    inputs['x'+i]='codes';inputs['q'+i]='rank';inputs['s'+i]='sum';
    const dot='dot'+i,sum='sum'+i;
    expressions[dot]=['dot','x'+i,'q'+i];
    expressions[sum]=['widen','s'+i];
    if(i){
      expressions['p'+i]=['add',product,dot];
      expressions['c'+i]=['plus',correction,sum];
    }
    product=i?'p'+i:dot;
    correction=i?'c'+i:sum;
  }
  expressions.product=['weight',product,'factor'];
  expressions.translation=['scale',correction,'factor'];
  return support({inputs,operators,expressions,roots:['product','translation']});
}
export function reconstruction(){
  return support({inputs:{raw:'integer',bias:'integer',step:'integer',origin:'integer'},
    operators:{mul:{args:['integer','integer'],result:'integer',pure:true},
      sub:{args:['integer','integer'],result:'integer',pure:true}},
    expressions:{scaled:['mul','raw','step'],offset:['mul','bias','origin'],
      value:['sub','scaled','offset']},roots:['value']});
}
