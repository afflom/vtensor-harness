import {contract as browser} from '../graph-cost/policy.mjs';
const pure=(result,...args)=>({args,result,pure:true});
export const contract={
  target:browser.target,
  inputs:{platform:'target',release:'executable',incidence:'orderedUses',scope:'useLaw',
    integer:'coefficientLaw',lifetime:'blockScope',columns:'columnFold',reference:'scoreOracle',rejection:'failureEffects',
    clocks:'measuredSites',paired:'pairedEndpoints'},
  operators:{
    bind:pure('owner','target','executable'),
    classify:pure('demand','owner','orderedUses','useLaw'),
    factor:pure('shared','demand','coefficientLaw'),
    borrow:pure('view','shared','blockScope'),
    consume:pure('fold','view','columnFold'),
    observe:pure('agreement','fold','scoreOracle','failureEffects'),
    compare:pure('columnTrial','agreement','measuredSites','pairedEndpoints')
  },
  outcome:'columnTrial'
};
