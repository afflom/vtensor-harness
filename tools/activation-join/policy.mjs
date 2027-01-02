import {contract as browser} from '../graph-cost/policy.mjs';
const pure=(result,...args)=>({args,result,pure:true});
export const contract={
  target:browser.target,
  inputs:{platform:'target',release:'executable',volume:'image',layout:'orderedSplit',
    proof:'fixedCover',families:'projectionGrants',receiver:'frameBarrier',columns:'sharedLaw',
    reference:'obligations',clocks:'browserEndpoints'},
  operators:{
    bind:pure('owner','target','executable'),
    project:pure('coordinates','owner','image','orderedSplit'),
    partition:pure('obligationsByOwner','coordinates','fixedCover'),
    prepare:pure('reader','coordinates','projectionGrants'),
    settle:pure('authorized','reader','obligationsByOwner','frameBarrier'),
    reduce:pure('outputs','authorized','sharedLaw'),
    observe:pure('activationTrial','outputs','obligations','browserEndpoints')
  },
  outcome:'activationTrial'
};
