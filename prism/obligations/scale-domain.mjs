// Distribute an integer scale over only the terms in its support. Track
// the coefficient, activation and factor indices symbolically through
// every widening and reduction before selecting a physical instruction.
import assert from 'node:assert/strict';
import {support} from './support.mjs';
import {evaluator} from './evaluate.mjs';
const binary=(result,...args)=>({result,args,pure:true});

export function factor({bytes,words,sums,bits,order},domain,difference){
  const {lanes,group,activation,code,scale}=domain;
  assert([bytes,words,sums,bits,lanes,group,activation,code,scale].every(n=>Number.isSafeInteger(n)&&n>0));
  assert.equal(bytes,2*words);
  assert.equal(words,2*sums);
  assert.equal(group,2*bytes);
  assert.equal(lanes%group,0);
  assert.equal(order.length,bytes);
  assert.equal(bits,bytes*8);
  const bound=(width,v)=>{
    assert(Number.isSafeInteger(v)&&v<2**(width-1),'integer range not proved');
    return v;
  };
  assert(activation<=2**(bits/bytes-1)&&code<=2**(bits/bytes-1));
  const term=bound(bits/words,activation*code);
  const pair=bound(bits/words,term*bytes/words);
  const factor=bound(bits/words,scale);
  const scaled=bound(bits/sums,pair*scale*group/bytes);
  const total=bound(bits/sums,scaled*(lanes/group));
  const bounds={term,pair,factor,scaled,total};
  const inputs={a:'bytes',x:'bytes',b:'bytes',y:'bytes',scales:'factors'};
  const operators={add:binary('terms','products','products'),dot:binary('sums','interleaved','factors')};
  const expressions={},roots=[],operations={add:(a,b)=>a.map((p,i)=>[p,b[i]]),
    dot:(z,s)=>Array.from({length:sums},(_,i)=>z.slice(i*2,i*2+2).flatMap((terms,j)=>
      terms.map(([w,x])=>[w,x,s[j]])))};
  const halves=Array.from({length:bytes/words},(_,i)=>i);
  const shuffle=[];
  for(const h of halves){
    operators['mul'+h]=binary('products','bytes','bytes');
    operations['mul'+h]=(w,x)=>Array.from({length:words},(_,j)=>{
      const k=h*words+j;
      return [w[k],x[k]];
    });
    operators['zip'+h]=binary('interleaved','terms','terms');
    const indices=order.slice(h*words,(h+1)*words);
    shuffle.push(indices);
    operations['zip'+h]=(a,b)=>indices.map(i=>[...a,...b][i]);
  }
  for(const [w,x] of [['a','x'],['b','y']]){
    for(const h of halves)expressions[w+h]=['mul'+h,w,x];
    expressions[w+'sum']=['add',...halves.map(h=>w+h)];
  }
  for(const h of halves){
    expressions['terms'+h]=['zip'+h,'asum','bsum'];
    expressions['out'+h]=['dot','terms'+h,'scales'];
    roots.push('out'+h);
  }
  const program=support({inputs,operators,expressions,roots});
  const run=evaluator(program,operations);
  const indices=off=>Array.from({length:bytes},(_,i)=>off+i);
  const symbolic=run(indices(0),indices(0),indices(bytes),indices(bytes),halves).flat();
  const mask=xs=>xs.reduce((v,i)=>v|1<<i,0);
  assert.equal(symbolic.length,words);
  for(const [lane,triples] of symbolic.entries()){
    const expected=Array.from({length:group/words},(_,k)=>lane+k*words);
    const actual=triples.map(([w,x,s])=>{
      assert.equal(w,x);
      assert.equal(s,Math.floor(w/bytes));
      return w;
    });
    assert.equal(difference(mask(expected),mask(actual)),0);
    assert.deepEqual(actual,expected);
  }
  return {program,shuffle,bounds,symbolic};
}
