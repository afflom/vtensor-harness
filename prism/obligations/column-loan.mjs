// An execution exposes one construction per block, a publication per
// ownership transfer, and a consumption per dependent activation block.
// Price logical spans independently. Caches and register allocation are
// properties of a physical realization, outside this relation.
import assert from 'node:assert/strict';
import {support} from './support.mjs';
import {evaluator} from './evaluate.mjs';

export function traffic(){
  const graph=support({
    inputs:{blocks:'visits',uses:'visits',extent:'span',transfer:'span'},
    operators:{
      bytes:{args:['visits','span'],result:'bytes',pure:true},
      sum:{args:['bytes','bytes'],result:'bytes',pure:true}
    },
    expressions:{
      write:['bytes','blocks','extent'],read:['bytes','uses','extent'],
      publish:['bytes','blocks','transfer'],both:['sum','publish','publish'],
      access:['sum','read','write'],total:['sum','access','both']
    },
    roots:['write','read','publish','total']
  });
  const check=n=>{
    assert(Number.isSafeInteger(n)&&n>=0,'Invalid byte or visit count');
    return n;
  };
  const run=evaluator(graph,{bytes:(n,size)=>check(n*size),sum:(a,b)=>check(a+b)});
  function price({blocks,uses,extent,transfer}){
    for(const n of [blocks,uses,extent,transfer])check(n);
    assert(extent>0&&uses>=blocks&&!!blocks===!!uses);
    const [write,read,publish,total]=run(blocks,uses,extent,transfer);
    return {write,read,publish,total};
  }
  return {graph,price};
}
