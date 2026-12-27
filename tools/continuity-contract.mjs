// Preserve the measured dependency graph separately from the deployed worker.
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import model from '../prism/harness-model.json' with {type:'json'};
import trial from '../prism/continuity.json' with {type:'json'};
const file=path=>kappa(readFileSync(new URL('../'+path,import.meta.url)));
const steps=[
  ['catalog',file('prism/experts.json'),[]],
  ['weights',trial.weights,['catalog']],
  ['basis',file('prism/products/grid.bin'),[]],
  ['trace',file('prism/route-sample.json'),['weights']],
  ['layout',file('prism/tensor-layout.json'),['weights']],
  ['coordinate',file('prism/products/disclosed.rs'),['basis']],
  ['ranks',file('prism/products/symbols.rs'),['coordinate']],
  ['plan',file('prism/products/ordered.rs'),['ranks']],
  ['authority',file('prism/products/continuity.rs'),['plan','layout']],
  ['control',file('prism/products/rows.rs'),['basis']],
  ['activation',file('tools/measure-continuity.rs'),['authority','trace','control']],
  ['assembly',file('tools/build-continuity.sh'),['activation']],
  ['source-set',trial.program,['assembly']],
  ['native',trial.native.module,['source-set']],
  ['simd',trial.chromium.module,['source-set']],
  ['host',file('tools/measure-continuity.mjs'),['trace','layout','catalog']],
  ['ordered-words',trial.output,['host','native','simd','control']],
  ['accounting',file('prism/continuity.json'),['ordered-words']],
  ['agreement',file('test/continuity.test.mjs'),['accounting']],
].map(([id,payloadKappa,requires])=>({id,payloadKappa,requires}));
export const request={action:'create',initialCredits:model.facets.desiredState.flowControl.initialCredits,steps};
if(import.meta.main)console.log(JSON.stringify(request));
