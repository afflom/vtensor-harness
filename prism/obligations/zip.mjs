// A finite, immutable map zipped with a second input and consumed by
// one ordered reduction. Values have no addressable users outside the fold.
// The coordinate ports bind the same ordinal on both sides of each step.
import assert from 'node:assert/strict';
import {support,lowerSupport} from './support.mjs';

export function orderedZip(extent){
  assert(Number.isSafeInteger(extent)&&extent>0);
  const ordinals=Array.from({length:extent},(_,i)=>String(i));
  const indices=Object.fromEntries(ordinals.map(i=>['i'+i,'ordinal']));
  const groupNames=ordinals.map(i=>'g'+i);
  const producer=support({inputs:{source:'operand',...indices},operators:{
    prepare:{args:['operand','ordinal'],result:'group',pure:true}
  },expressions:Object.fromEntries(groupNames.map((name,i)=>[name,['prepare','source','i'+i]])),
    roots:groupNames});
  const expressions={};
  let previous='seed';
  for(const i of ordinals){
    expressions['x'+i]=['select','input','i'+i];
    expressions['a'+i]=['step',previous,'g'+i,'x'+i];
    previous='a'+i;
  }
  const fold=support({inputs:{seed:'sum',input:'activation',...indices,
    ...Object.fromEntries(groupNames.map(name=>[name,'group']))},
    operators:{select:{args:['activation','ordinal'],result:'lane',pure:true},
      step:{args:['sum','group','lane'],result:'sum',pure:true}},
    expressions,roots:[previous]});
  return {producer,fold,ordinals};
}

export function bindZip({producer,fold,ordinals},bind){
  assert.deepEqual({producer,fold,ordinals},orderedZip(ordinals.length));
  const prepare=lowerSupport(producer,[bind.operand,...ordinals],bind);
  const reduce=lowerSupport(fold,[bind.seed,bind.activation,...ordinals,
    ...ordinals.map(bind.slot)],bind);
  assert.equal(prepare.outputs.length,ordinals.length);
  assert.equal(reduce.outputs.length,1);
  return {prepare,reduce};
}
