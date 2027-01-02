import {contract as browser} from '../reader-join/policy.mjs';
const pure=(result,...args)=>({args,result,pure:true});
export const contract={
  target:browser.target,
  inputs:{platform:'target',release:'executable',route:'orderedIncidence',authority:'generation',
    grant:'transportCapacity',ingress:'exclusivePlacement',dependency:'proofDomain',
    withdrawal:'settlement',oracle:'numericalReference',cost:'exclusiveIntervals',comparison:'pairedEndpoints'},
  operators:{
    bind:pure('reader','target','executable','generation'),
    project:pure('coordinates','reader','orderedIncidence','proofDomain'),
    discharge:pure('available','reader','transportCapacity','exclusivePlacement','proofDomain'),
    issue:pure('preparation','coordinates','available'),
    join:pure('orderedResult','preparation','settlement','numericalReference'),
    price:pure('transportTrial','orderedResult','exclusiveIntervals','pairedEndpoints')
  },
  outcome:'transportTrial'
};
