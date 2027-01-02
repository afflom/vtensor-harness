// Authoritative port types are independent of the submitted expression.
import baseline from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import platform from '../../prism/platform/binding.json' with {type:'json'};
const relation=(result,...args)=>({args,result,pure:true});
export const contract={
  target:platform.targets.find(t=>t.model===baseline.worker.modelKappa),
  inputs:{platform:'target',release:'executable',clocks:'disjointIntervals',
    transport:'readerBytes',occupancy:'physicalBytes',dense:'denseWork',
    routed:'selectedWork',reference:'numericalOracle',observer:'instrumentation'},
  operators:{
    bind:relation('owner','target','executable'),
    partition:relation('duration','owner','disjointIntervals'),
    account:relation('space','owner','readerBytes','physicalBytes'),
    contract:relation('work','owner','denseWork','selectedWork'),
    compare:relation('comparison','duration','work','space','numericalOracle'),
    observe:relation('diagnostic','comparison','instrumentation')
  },
  outcome:'diagnostic'
};
