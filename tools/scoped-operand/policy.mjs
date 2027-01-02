// The browser grants a comparison, never publication. A shared operand
// must stay inside the successful producer and its entire ordered use.
import {contract as measurement} from '../graph-cost/policy.mjs';
const relation=(result,...args)=>({args,result,pure:true});
export const contract={
  target:measurement.target,
  inputs:{platform:'target',release:'executable',producer:'validatedConstructor',
    consumer:'orderedFold',domain:'columnPartition',numerics:'scoreReference',
    failures:'withdrawal',price:'pairedEndpoints',accounting:'workAndSpace'},
  operators:{
    bind:relation('owner','target','executable'),
    disclose:relation('use','orderedFold','columnPartition'),
    borrow:relation('scopedValue','owner','validatedConstructor','use'),
    preserve:relation('obligation','scopedValue','scoreReference','withdrawal'),
    compare:relation('scopedTrial','obligation','pairedEndpoints','workAndSpace')
  },
  outcome:'scopedTrial'
};
