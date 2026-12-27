import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import evidence from '../prism/computation.json' with {type:'json'};
const file=path=>kappa(readFileSync(new URL('../'+path,import.meta.url)));
const steps=[
  ['application',graph.modelKappa,[]],
  ['guest',file('prism/capabilities.json'),['application']],
  ['join',file('prism/fulfillment.json'),['application']],
  ['schedule',file('src/prism/schedule.mjs'),['join']],
  ['intent',file('src/prism/intent.mjs'),['guest','schedule']],
  ['outcome',file('src/prism/fulfillment.mjs'),['intent','join']],
  ['capability',file('src/prism/realization.mjs'),['intent']],
  ['contract',evidence.prismModel.modelKappa,['application']],
  ['kernel',evidence.wasm.blake3,['contract']],
  ['witness',file('prism/computation.json'),['kernel']],
  ['execution',file('src/prism/execution.mjs'),['witness']],
  ['identity',file('src/prism/admission.mjs'),['application']],
  ['telemetry',file('src/telemetry.mjs'),['application']],
  ['runtime',file('src/prism/numerical.mjs'),['intent','execution','identity','telemetry']],
  ['resolver',file('src/prism/computation.mjs'),['runtime']],
  ['grant',file('src/prism/grant.mjs'),['identity','outcome']],
  ['host',file('src/prism/provider.mjs'),['grant']],
  ['facets',file('src/prism/facets.mjs'),['application']],
  ['binding',file('src/prism/application.mjs'),['capability','host','facets','resolver']],
  ['import',file('tools/import-layout.mjs'),['application']],
  ['layout',file('prism/tensor-layout.json'),['import']],
  ['application-check',file('test/intent.test.mjs'),['layout','binding','intent']],
  ['stage',file('tools/stage-computation.mjs'),['application-check']],
  ['fulfillment',file('test/fulfillment.test.mjs'),['stage','grant']],
  ['sequence',file('test/computation-grant.test.mjs'),['fulfillment']],
  ['measure',file('tools/measure-computation.mjs'),['resolver']],
  ['receipt',file('prism/computation-receipts.json'),['measure']],
  ['basis',file('prism/products/grid.bin'),['application']],
  ['coordinates',file('prism/products/packed.rs'),['basis']],
  ['ordered',file('tools/console-fold.rs'),['coordinates','kernel']],
  ['reference',file('tools/check-browser-fold.rs'),['basis']],
  ['agreement',file('tools/check-computation.sh'),['ordered','reference']],
  ['words',file('prism/computation-fold.json'),['agreement']],
  ['check',file('test/computation.test.mjs'),['receipt','sequence','words']],
].map(([id,payloadKappa,requires])=>({id,payloadKappa,requires}));
export const request={action:'create',initialCredits:graph.facets.desiredState.flowControl.initialCredits,steps};
if(import.meta.main)console.log(JSON.stringify(request));
