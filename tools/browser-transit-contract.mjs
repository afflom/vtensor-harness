// Join transport evidence to the measured signed/recurrent worker.
import {original} from './browser-control.mjs';
const prior=original();
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import evidence from '../prism/browser-transit.json' with {type:'json'};

const source=path=>kappa(readFileSync(new URL('../'+path,import.meta.url)));
const {early,serial}=evidence.workers;
const steps=[
  ['arithmetic',source('prism/browser-fold-flow.json'),[]],
  ['worker',evidence.worker,['arithmetic']],
  ['source',prior.gather,[]],
  ['grant',source('src/prism/browser.mjs'),[]],
  ['provider',source('src/prism/residency.mjs'),['source','grant']],
  ['settlement',source('src/host/weight-reader.mjs'),['provider']],
  ['control',serial.application,['settlement']],
  ['change',source('tools/browser-transit.patch'),['provider']],
  ['binding',source('tools/build-browser-transit.sh'),['change','control']],
  ['early',early.application,['binding','settlement']],
  ['prompt',source('prism/browser-fold.json'),['worker']],
  ['capture',source('tools/transport-bound.mjs'),['control','prompt']],
  ['route',source('prism/route-sample.json'),['capture']],
  ['measure',source('tools/measure-fresh.mjs'),['control','early','prompt']],
  ['phases',source('tools/route-phases.mjs'),['route','measure']],
  ['observations',source('prism/browser-transit.json'),['phases']],
  ['acceptance',source('test/browser-transit.test.mjs'),['observations']],
].map(([id,payloadKappa,requires])=>({id,payloadKappa,requires}));
export const request={action:'create',initialCredits:graph.facets.desiredState.flowControl.initialCredits,steps};
if(import.meta.main)console.log(JSON.stringify(request));
