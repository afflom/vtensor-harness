// Admission for the measured browser refinements. Application identity stays
// attached to the reference. The three worker artifacts have distinct digests.
import {original} from './browser-control.mjs';
const prior=original();
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};

const source = path => kappa(readFileSync(new URL('../'+path,import.meta.url)));
const steps=[];
function bind(id,path,...requires) {
  steps.push({id,payloadKappa:source(path),requires});
}
bind('reference','prism/routed-verification.json');
bind('worker','pages/activations/src/lib.rs','reference');
bind('route','pages/route.patch','worker');
bind('grid','prism/products/grid.bin','reference');
bind('coordinates','prism/products/disclosed.rs','grid');
bind('alphabet','prism/products/rows.rs','coordinates');
bind('packed','prism/products/packed.rs','alphabet');
bind('signed','tools/packed-simd.rs','packed');
bind('resolve','native/resolve-vector.mjs','worker');
bind('activation','native/pointwise.rs','resolve');
bind('contraction','tools/browser-fold.patch','route','signed','activation');
bind('compact','tools/build-browser-fold.sh','contraction');
bind('oracle','tools/check-browser-fold.rs','signed','alphabet');
bind('block-test','tools/check-browser-fold.sh','oracle');
bind('reduction','prism/products/ops.rs','worker');
bind('factors','prism/products/radix.rs','reduction');
bind('scratch','tools/browser-factors.patch','factors','compact');
bind('recurrent','tools/build-browser-factors.sh','scratch');
steps.push({id:'provider',payloadKappa:prior.gather,requires:['route']});
bind('probe','tools/probe-browser.mjs','provider','recurrent');
bind('stream','tools/measure-fresh.mjs','probe');
bind('timing','tools/summarize-browser-fold.mjs','stream','reference');
bind('driver','tools/compare-browser-fold.sh','timing','compact','recurrent');
bind('comparison','prism/browser-fold.json','driver');
bind('numerical','tools/check-browser-scores.mjs','probe','reference');
bind('agreement','prism/browser-scores.json','numerical');
bind('acceptance','test/browser-fold.test.mjs','agreement','comparison','block-test');
export const request = {action:'create',
  initialCredits:graph.facets.desiredState.flowControl.initialCredits,steps};
if (import.meta.main) console.log(JSON.stringify(request));
