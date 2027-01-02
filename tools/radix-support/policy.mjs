import {contract as browser} from '../graph-cost/policy.mjs';
const pure=(result,...args)=>({args,result,pure:true});
export const contract={
  target:browser.target,
  inputs:{platform:'target',release:'executable',producer:'checkedProducts',coordinates:'exactRadix',
    extent:'finiteCells',consumer:'orderedMerge',reference:'scoreOracle',rejection:'failureEffects',
    clocks:'measuredSites',paired:'pairedEndpoints'},
  operators:{
    bind:pure('owner','target','executable'),
    project:pure('writes','owner','checkedProducts','exactRadix'),
    union:pure('support','writes','finiteCells'),
    enumerate:pure('fold','support','orderedMerge'),
    observe:pure('agreement','fold','scoreOracle','failureEffects'),
    compare:pure('supportTrial','agreement','measuredSites','pairedEndpoints')
  },
  outcome:'supportTrial'
};
