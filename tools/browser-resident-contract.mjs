// Reproduce the Prism Console dependency checkpoint for the paired trial.
// Clock readings and numerical agreement are checked independently.
import {original} from './browser-control.mjs';
const prior=original();
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import model from '../prism/harness-model.json' with {type:'json'};
import control from '../prism/browser-transit.json' with {type:'json'};
import evidence from '../prism/browser-resident.json' with {type:'json'};
const file=path=>kappa(readFileSync(new URL('../'+path,import.meta.url)));
const steps=[
  ['arithmetic',file('prism/browser-fold-flow.json'),[]],
  ['worker',control.worker,['arithmetic']],
  ['catalog',control.weights,[]],
  ['prior',file('prism/browser-transit-flow.json'),['worker','catalog']],
  ['control',evidence.applications.control,['prior']],
  ['source',prior.gather,['catalog']],
  ['geometry',prior.placement,[]],
  ['cost',file('src/prism/residency.mjs'),['geometry']],
  ['grant',file('src/prism/cells.mjs'),['cost']],
  ['return',file('tools/browser-resident.patch'),['source','grant']],
  ['binding',file('pages/bind-worker.mjs'),['return']],
  ['build',file('tools/build-browser-resident.sh'),['binding','control']],
  ['indexed',evidence.applications.indexed,['build','worker']],
  ['timing',file('tools/measure-fresh.mjs'),['control','indexed']],
  ['reference',file('prism/browser-scores.json'),['prior']],
  ['equivalence',file('tools/check-browser-scores.mjs'),['reference','indexed']],
  ['settlement',file('tools/route-phases.mjs'),['timing']],
  ['comparison',file('tools/compare-browser-resident.mjs'),['settlement','equivalence']],
  ['trials',file('prism/browser-resident.json'),['comparison']],
  ['verification',file('test/browser-resident.test.mjs'),['trials']],
].map(([id,payloadKappa,requires])=>({id,payloadKappa,requires}));
export const request={action:'create',initialCredits:model.facets.desiredState.flowControl.initialCredits,steps};
if(import.meta.main)console.log(JSON.stringify(request));
