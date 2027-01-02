import {contract as browser} from '../graph-cost/policy.mjs';
const pure=(result,...args)=>({args,result,pure:true});
export const contract={
  target:browser.target,
  inputs:{platform:'target',release:'executable',route:'orderedIncidence',domain:'acquisitionDomain',
    producer:'digestCompletion',ingress:'placement',consumer:'validatedView',clock:'ownerTimeline',
    support:'equivalenceClasses',capacity:'physicalLedger',oracle:'numericalReference'},
  operators:{
    bind:pure('reader','target','executable'),
    project:pure('demand','reader','orderedIncidence','acquisitionDomain'),
    observe:pure('observation','demand','digestCompletion'),
    settle:pure('publication','demand','placement','validatedView'),
    join:pure('frontier','observation','publication','ownerTimeline'),
    exclude:pure('elapsed','frontier','equivalenceClasses'),
    price:pure('diagnostic','elapsed','physicalLedger','numericalReference')
  },
  outcome:'diagnostic'
};
