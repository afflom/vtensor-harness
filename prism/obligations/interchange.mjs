// Price the two possible live frontiers of a column × group traversal.
// The float carry and immutable encoded input are common to both cuts.
import assert from 'node:assert/strict';
import {support,lowerSupport} from './support.mjs';
import {evaluator} from './evaluate.mjs';

export function interchange({lifetime,order,groups,lanes,integer},law,layout){
  assert.equal(law.integer,integer);
  assert.deepEqual(order,Array.from({length:groups},(_,i)=>i));
  assert.equal(groups,law.groups);
  assert.equal(lanes,law.lanes);
  const {uses,axes}=lifetime.view;
  assert.equal(uses.length,1);
  assert.deepEqual(uses[0].over,law.independent);
  assert(uses[0].over.length===1&&!axes.includes(uses[0].over[0]));
  const {vector,coefficient,carry}=layout;
  for(const n of [groups,lanes,vector,coefficient,carry])assert(Number.isSafeInteger(n)&&n>0);
  assert(Number.isSafeInteger(groups*coefficient*vector));
  const group=vector*coefficient,partial=vector*carry;
  const graph=support({inputs:{groups:'count',columns:'count',group:'bytes',partial:'bytes'},operators:{
    footprint:{args:['count','bytes'],result:'bytes',pure:true},
    live:{args:['bytes','bytes'],result:'bytes',pure:true},
    smaller:{args:['bytes','bytes'],result:'flag',pure:true}
  },expressions:{resident:['footprint','groups','group'],sums:['footprint','columns','partial'],
    streamed:['live','group','sums'],interchange:['smaller','streamed','resident']},
    roots:['interchange','resident','streamed']});
  const run=evaluator(graph,{footprint:(n,b)=>n*b,live:(a,b)=>a+b,smaller:(a,b)=>a<b});
  const price=columns=>{
    assert(Number.isSafeInteger(columns)&&columns>0&&Number.isSafeInteger(columns*partial+group));
    const [stream,resident,streamed]=run(groups,columns,group,partial);
    return {stream,resident,streamed};
  };
  const lower=lowerSupport(graph,[String(groups),'columns.len().min($span)',String(group),String(partial)],{
    footprint:(a,b)=>a+' * '+b+'usize',live:(a,b)=>a+' + '+b,smaller:(a,b)=>a+' < '+b
  });
  return {price,lower,key:graph.key,group,partial};
}
