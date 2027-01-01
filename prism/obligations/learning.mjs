// The price table starts empty for a fresh owner. Inside one scope a
// completed observation can fill an absent method exactly once. A later
// comparison in that scope can use at most one such fill per method.
// No independence of elapsed times or stability of prices is required.
import assert from 'node:assert/strict';
import {support} from './support.mjs';
import {evaluator} from './evaluate.mjs';

export function learning(methods,profiles){
  assert(methods.length&&new Set(methods).size===methods.length);
  assert(profiles.length&&profiles.every(p=>p.length&&p.every(m=>methods.includes(m))));
  const required=methods.filter(m=>profiles.every(p=>p.includes(m)));
  const inputs={priced:'count'},expressions={};
  const sum=names=>names.reduce((a,b)=>{
    const name='sum'+Object.keys(expressions).length;
    expressions[name]=['add',a,b];
    return name;
  });
  const completed=methods.map((_,i)=>{
    const key='method'+i;
    inputs[key]='count';
    return key;
  });
  // Every key that reached a comparison had to observe each method
  // common to all admissible portfolios. Bound distinct keys separately
  // from comparisons, which can use the same key repeatedly.
  const keys=required.reduce((prior,method,i)=>{
    const name='keys'+i;
    expressions[name]=['minimum',prior,completed[methods.indexOf(method)]];
    return name;
  },'priced');
  const eligible=completed.map((key,i)=>{
    const id='possible'+i;
    expressions[id]=['minimum',key,keys];
    return id;
  });
  const total=sum(completed),capacity=sum(eligible);
  expressions.minimumFills=['residual',total,'priced'];
  expressions.unused=['residual','minimumFills',capacity];
  const binary={args:['count','count'],result:'count',pure:true};
  const program=support({inputs,operators:{add:binary,minimum:binary,residual:binary},expressions,
    roots:[total,'minimumFills','unused',keys]});
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  const observe=evaluator(program,{add:(a,b)=>{
    const c=a+b;
    assert(valid(c));return c;
  },minimum:Math.min,residual:(a,b)=>Math.max(0,a-b)});
  function bound(counters,priced){
    const values=methods.map(method=>counters[method]);
    assert([...values,priced].every(valid));
    const [joins,fills,unspent,keyLimit]=observe(priced,...values);
    assert(priced<=joins&&unspent<=fills);
    return {joins,priced,fills,unspent,keyLimit};
  }
  return {program,bound};
}
