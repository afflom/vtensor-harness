// Decompose fresh-reader traffic along the same ownership edges in
// bytes and jobs independently. A receipt denotes one distinct payload.
// It cannot count towards both a read-side and a placed-side proof.
import {support} from './support.mjs';
import {evaluator} from './evaluate.mjs';

export function ledger(){
  const inputs={},operators={},expressions={},roots=[];
  const partitions=[
    ['jobs','proofJobs','peerViews','sharedProofJobs','leafReads','localProofs','repeatedReads'],
    ['bytes','localUniqueBytes','peerViewBytes','sharedProofBytes','localBytes','localProofBytes','repeatedBytes']
  ];
  for(const [unit,total,peer,placed,all,local,repeats] of partitions){
    for(const input of [total,peer,placed,all])inputs[input]=unit;
    operators[unit]={args:[unit,unit],result:unit,pure:true};
    expressions[unit+'Unassigned']=[unit,total,peer];
    expressions[local]=[unit,unit+'Unassigned',placed];
    expressions[repeats]=[unit,all,total];
    roots.push(local,repeats);
  }
  inputs.sourceBytes='bytes';
  expressions.otherBytes=['bytes','sourceBytes','localBytes'];
  roots.push('otherBytes');
  const plan=support({inputs,operators,expressions,roots});
  const diff=(a,b)=>{
    if(a<b)throw Error('Overlapping proof claims');
    return a-b;
  };
  const run=evaluator(plan,{bytes:diff,jobs:diff});
  return {key:plan.key,resolve(record){
    const values=Object.keys(inputs).map(k=>record[k]);
    if(!values.every(x=>Number.isSafeInteger(x)&&x>=0))throw Error('Missing proof accounting');
    const xs=run(...values);
    const result=Object.fromEntries(roots.map((k,i)=>[k,xs[i]]));
    const same=(jobs,bytes)=>{
      if((jobs===0)!==(bytes===0)||bytes<jobs)throw Error('Invalid proof partition');
    };
    same(result.localProofs,result.localProofBytes);
    same(result.repeatedReads,result.repeatedBytes);
    same(record.sharedProofJobs,record.sharedProofBytes);
    same(record.peerViews,record.peerViewBytes);
    return result;
  }};
}
