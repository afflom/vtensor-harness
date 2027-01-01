// Factor a packed sign plane through the demanded output coordinates.
// The magnitude, sign source and output order are independent operands.
import assert from 'node:assert/strict';
import {support} from './support.mjs';

export function orientation({lanes,byte,extent},parts){
  assert([lanes,byte,extent].every(n=>Number.isSafeInteger(n)&&n>0));
  assert.equal(extent%byte,0);
  assert.equal(extent%lanes,0);
  const all=parts.flat();
  assert.equal(all.length,extent);
  assert.deepEqual([...all].sort((a,b)=>a-b),Array.from({length:extent},(_,i)=>i));
  const inputs={plane:'packed'},expressions={},operators={};
  const op=(name,args,result)=>operators[name]={args,result,pure:true};
  op('broadcast',['packed'],'vector');
  op('nonzero',['vector'],'mask');
  op('orient',['vector','mask'],'vector');
  expressions.bits=['broadcast','plane'];
  const projections={},selectors={};
  const roots=parts.map((part,i)=>{
    assert.equal(part.length,lanes);
    const vector='m'+i;
    inputs[vector]='vector';
    const bytes=part.map(p=>Math.floor(p/byte));
    const masks=part.map(p=>2**(p%byte));
    const project='project_'+bytes.join('_'),select='select_'+masks.join('_');
    projections[project]=bytes;
    selectors[select]=masks;
    op(project,['vector'],'vector');
    op(select,['vector'],'vector');
    expressions['p'+i]=[project,'bits'];
    expressions['s'+i]=[select,'p'+i];
    expressions['n'+i]=['nonzero','s'+i];
    expressions['out'+i]=['orient',vector,'n'+i];
    return 'out'+i;
  });
  return {program:support({inputs,operators,expressions,roots}),projections,selectors};
}
