// A contracted scale multiplies each accumulator lane per consumer.
// A distributed scale multiplies each coefficient once at preparation.
// The support counts scalar operations, never elapsed time or bandwidth.
import assert from 'node:assert/strict';
import {support} from './support.mjs';
import {evaluator} from './evaluate.mjs';

export function factors(){
  const work=support({
    inputs:{prepared:'groups',consumed:'groups',lanes:'lanes',partials:'lanes',unit:'bytes',scaled:'bytes',blocks:'blocks'},
    operators:{
      count:{args:['groups','lanes'],result:'products',pure:true},
      minimum:{args:['products','products'],result:'products',pure:true},
      charge:{args:['blocks','bytes'],result:'footprint',pure:true}
    },
    expressions:{
      dependent:['count','consumed','lanes'],fold:['count','consumed','partials'],
      expand:['count','prepared','lanes'],floor:['minimum','fold','expand'],before:['charge','blocks','unit'],after:['charge','blocks','scaled']
    },
    roots:['dependent','fold','expand','before','after','floor']
  });
  const mul=(a,b)=>{
    const result=a*b;
    assert(Number.isSafeInteger(result)&&result>=0,'Unrepresentable factor count');
    return result;
  };
  const run=evaluator(work,{count:mul,charge:mul,minimum:Math.min});
  function price({prepared,consumed,lanes,partials,unit,scaled,blocks}){
    for(const value of [lanes,partials,unit,scaled])assert(Number.isSafeInteger(value)&&value>0);
    for(const value of [prepared,consumed,blocks])assert(Number.isSafeInteger(value)&&value>=0);
    assert(consumed>=prepared&&(prepared===0)===(consumed===0));
    assert(!!blocks===!!prepared&&prepared>=blocks);
    assert.equal(lanes%partials,0);
    const [dependent,fold,expand,before,after,floor]=run(prepared,consumed,lanes,partials,unit,scaled,blocks);
    return {dependent,fold,expand,before,after,floor};
  }
  return {work,price};
}

// Attribute changed work to the compact call in every disclosed phase.
// The provider runs each admitted alternative once for a calibration tile.
export function partition(){
  const graph=support({
    inputs:{ordinary:'products',calibration:'products',shared:'products',sample:'products',
      runs:'visits'},
    operators:{
      repeat:{args:['products','visits'],result:'products',pure:true},
      sum:{args:['products','products'],result:'products',pure:true},
      rest:{args:['products','products'],result:'products',pure:true}
    },
    expressions:{
      evaluated:['repeat','calibration','runs'],total:['sum','ordinary','evaluated'],
      exposed:['sum','shared','sample'],other:['rest','total','exposed']
    },roots:['total','exposed','other']
  });
  const run=evaluator(graph,{repeat:(a,b)=>a*b,sum:(a,b)=>a+b,rest:(a,b)=>a-b});
  function resolve(ordinary,calibration,shared,sample,runs){
    const inputs=[ordinary,calibration,shared,sample,runs];
    const valid=x=>Number.isSafeInteger(x)&&x>=0;
    assert(inputs.every(valid)&&shared<=ordinary&&sample<=calibration&&runs>0);
    const result=run(...inputs);
    assert(result.every(valid));
    const [total,exposed,other]=result;
    return {total,exposed,other};
  }
  return {relation:graph.key,resolve};
}
