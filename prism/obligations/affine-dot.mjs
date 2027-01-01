// A change of origin in a finite coefficient space. The second input of
// relaxed_dot is constrained to the intersection of all host interpretations.
// Every adjacent pair is corrected before combining pairs from other vectors.
import assert from 'node:assert/strict';
import {support} from './support.mjs';
import {evaluator} from './evaluate.mjs';

export function affineDot({magnitude,activation,groups,lanes,factor},{bytes,words,sums,bits}){
  const [lo,hi]=activation;
  assert([magnitude,lo,hi,groups,lanes,factor,bytes,words,sums,bits].every(Number.isSafeInteger));
  assert(magnitude>0&&factor>0&&groups>0&&lanes>0&&bits>0&&words>0&&bytes>0&&sums>0);
  assert.equal(lanes%bytes,0);
  const width=bits/bytes;
  const bound=n=>2**(n-1);
  assert(lo<0&&hi>=0&&lo>=-bound(width)&&hi<bound(width));
  const offset=magnitude,top=magnitude+offset;
  assert(top<bound(width),'second operand has a sign bit');
  const pair=bytes/words;
  assert.equal(pair,2);
  assert.equal(words/sums,2);
  const partial=(n,m,w)=>{
    const maximum=n*m*Math.max(-lo,hi);
    assert(Number.isSafeInteger(maximum)&&maximum<bound(w),'unsafe accumulator');
    return maximum;
  };
  const bounds={encoded:partial(pair,top,bits/words),origin:partial(pair,offset,bits/words),
    corrected:partial(pair,magnitude,bits/words),combined:partial(lanes/words,magnitude,bits/words),
    total:partial(groups*lanes,magnitude*factor,bits/sums)};
  const inputs={base:'u7'};
  const operators={
    dot:{args:['i8','u7'],result:'pair',pure:true},
    subtract:{args:['pair','pair'],result:'pair',pure:true},
    add:{args:['pair','pair'],result:'pair',pure:true}
  };
  const expressions={},parts=[];
  let root;
  for(let first=0;first<lanes;first+=bytes){
    const j=parts.length;
    parts.push(Array.from({length:bytes},(_,k)=>first+k));
    inputs['x'+j]='i8';
    inputs['w'+j]='u7';
    expressions['raw'+j]=['dot','x'+j,'w'+j];
    expressions['shift'+j]=['dot','x'+j,'base'];
    expressions['net'+j]=['subtract','raw'+j,'shift'+j];
    if(root)expressions['sum'+j]=['add',root,'net'+j];
    root=(root?'sum':'net')+j;
  }
  return {offset,top,bounds,parts,program:support({inputs,operators,expressions,roots:[root]})};
}

// A linked reduction is a linear map over the dot results. Check every
// generator independently, allowing reassociation of modular adds and
// subtracts. Equality on the basis is sufficient because no nonlinear
// step or widening is admitted in this subgraph.
export function reduction(parts,steps){
  const inputs={},operators={},expressions={},stack=[];
  for(const [i] of parts.entries()){
    inputs['raw'+i]='pair';
    inputs['bias'+i]='pair';
  }
  for(const op of ['add','subtract'])operators[op]={args:['pair','pair'],result:'pair',pure:true};
  for(const [i,op] of steps.entries()){
    if(Object.hasOwn(inputs,op)){stack.push(op);continue;}
    assert(Object.hasOwn(operators,op)&&stack.length>=2,'invalid pair arithmetic');
    const name='v'+i;
    expressions[name]=[op,...stack.splice(-2)];
    stack.push(name);
  }
  assert.equal(stack.length,1);
  const program=support({inputs,operators,expressions,roots:stack});
  const run=evaluator(program,{add:(a,b)=>a+b,subtract:(a,b)=>a-b});
  const basis=Object.keys(inputs);
  for(const k of basis){
    const [value]=run(...basis.map(x=>Number(x===k)));
    assert.equal(value,k.startsWith('raw')?1:-1,'incorrect correction prior to widening');
  }
  return program.key;
}
