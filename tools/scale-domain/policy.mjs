import {contract as browser} from '../graph-cost/policy.mjs';
const pure=(result,...args)=>({args,result,pure:true});
export const contract={
  target:browser.target,
  inputs:{platform:'target',release:'executable',coordinates:'laneRelation',codec:'encodedDomain',
    scale:'scaleSupport',integer:'exactRange',consumer:'orderedFold',domain:'columnPartition',oracle:'numericalReference',
    rejection:'invalidInputs',clock:'exclusiveIntervals',capacity:'physicalLedger'},
  operators:{
    bind:pure('reader','target','executable'),
    partition:pure('laneDomain','reader','laneRelation','encodedDomain'),
    factor:pure('prepared','laneDomain','scaleSupport','exactRange'),
    share:pure('borrow','prepared','orderedFold','columnPartition'),
    preserve:pure('obligation','borrow','numericalReference','invalidInputs'),
    price:pure('factorTrial','obligation','exclusiveIntervals','physicalLedger')
  },
  outcome:'factorTrial'
};
