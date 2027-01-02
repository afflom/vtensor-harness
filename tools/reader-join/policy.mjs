import {contract as browser} from '../scoped-operand/policy.mjs';
const law=(result,...args)=>({args,result,pure:true});
export const contract={
  target:browser.target,
  inputs:{platform:'target',release:'executable',route:'orderedIncidence',storage:'disjointRanges',
    arrival:'atomicGeneration',reader:'pinnedReader',authority:'gatherAuthority',oracle:'numericalReference',
    failure:'withdrawal',clock:'exclusiveIntervals',comparison:'pairedEndpoints'},
  operators:{
    bind:law('owner','target','executable'),
    disclose:law('prepared','owner','orderedIncidence','disjointRanges','gatherAuthority'),
    drain:law('exclusive','pinnedReader','atomicGeneration'),
    publish:law('descriptor','prepared','exclusive'),
    consume:law('orderedResult','descriptor','orderedIncidence','numericalReference','withdrawal'),
    price:law('publicationTrial','orderedResult','exclusiveIntervals','pairedEndpoints')
  },
  outcome:'publicationTrial'
};
