import {contract as browser} from '../graph-cost/policy.mjs';
const pure=(result,...args)=>({args,result,pure:true});
export const contract={
  target:browser.target,
  inputs:{platform:'target',release:'executable',coordinates:'laneRelation',codec:'encodedDomain',
    scale:'scaleSupport',consumer:'orderedFold',domain:'columnPartition',oracle:'numericalReference',
    rejection:'invalidInputs',clock:'exclusiveIntervals',capacity:'physicalLedger'},
  operators:{
    bind:pure('reader','target','executable'),
    project:pure('layout','reader','laneRelation','encodedDomain'),
    commute:pure('prepared','layout','scaleSupport'),
    share:pure('borrow','prepared','orderedFold','columnPartition'),
    preserve:pure('obligation','borrow','numericalReference','invalidInputs'),
    price:pure('packedTrial','obligation','exclusiveIntervals','physicalLedger')
  },
  outcome:'packedTrial'
};
