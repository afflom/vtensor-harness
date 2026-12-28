// The two diagnostic workers used the preceding grant lifecycle. Keep the
// observation and the subsequent build as separate descendants of the index.
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import model from '../prism/harness-model.json' with {type:'json'};
import control from '../prism/browser-frames.json' with {type:'json'};
import indexed from '../prism/extent-frames.json' with {type:'json'};
const file=path=>kappa(readFileSync(new URL('../'+path,import.meta.url)));
const steps=[
  ['returns',file('tools/return-index.patch'),[]],
  ['mapped',file('tools/mapped-rows.patch'),['returns']],
  ['views',file('tools/rank-views.patch'),[]],
  ['controls',file('tools/browser-control.mjs'),['mapped','views']],
  ['resident',file('prism/browser-resident-flow.json'),['controls']],
  ['before',control.application,['resident']],
  ['trace',file('tools/trace-placement.mjs'),['resident']],
  ['partial',file('prism/browser-frames.json'),['trace','before']],
  ['index',file('tools/browser-extents.patch'),['resident']],
  ['driver',file('tools/build-browser-extents.sh'),['index']],
  ['after',indexed.application,['driver','before']],
  ['settled',file('prism/extent-frames.json'),['trace','after']],
  ['prices',file('src/prism/residency.mjs'),['index']],
  ['placement',file('src/prism/placement.mjs'),['prices']],
  ['intervals',file('test/return-index.test.mjs'),['placement','returns']],
  ['gather',file('src/prism/gather.mjs'),['resident']],
  ['route',file('prism/route-sample.json'),['resident']],
  ['decisions',file('test/extent-index.test.mjs'),['placement','route','gather']],
  ['timing',file('test/extent-runtime.test.mjs'),['partial','settled','decisions']],
  ['lifecycle',file('prism/computation-flow.json'),[]],
  ['application',model.modelKappa,['placement','intervals','gather','lifecycle']],
].map(([id,payloadKappa,requires])=>({id,payloadKappa,requires}));
export const request={action:'create',initialCredits:model.facets.desiredState.flowControl.initialCredits,steps};
if(import.meta.main)console.log(JSON.stringify(request));
