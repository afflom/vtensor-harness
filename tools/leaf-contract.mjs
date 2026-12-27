// Reproduce the Prism Console prism_flow_run requests from verified
// build records. Verification of this graph covers dependencies only.
import { readFileSync } from 'node:fs';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import model from '../prism/harness-model.json' with { type: 'json' };
import report from '../prism/leaf-inference.json' with { type: 'json' };
import pressure from '../prism/leaf-pressure.json' with { type: 'json' };

const { execution, flowControl } = model.facets.desiredState;
const file = name => kappa(readFileSync(new URL('../prism/' + name, import.meta.url)));
const digest = data => kappa(Buffer.from(JSON.stringify(data)));
const run = steps => ({
  action: 'create',
  initialCredits: flowControl.initialCredits,
  steps: steps.map(([id, payloadKappa, requires]) => ({ id, payloadKappa, requires })),
});
const comparison = file('leaf-inference.json');
const leaves = run([
  ['checkpoint', report.weights, []],
  ['catalog', report.catalog, ['checkpoint']],
  ['basis', execution.rowProgram.grid, []],
  ['activation', digest(report.request), ['checkpoint']],
  ['route', report.stage, ['activation', 'catalog']],
  ['coordinates', report.program, ['basis', 'catalog']],
  ['plan', report.program, ['activation', 'basis', 'route']],
  ['symbols', report.symbols, ['basis', 'coordinates']],
  ['kernel', report.kernel, ['symbols', 'plan']],
  ['pin', report.adapter, ['coordinates', 'route']],
  ['probe', report.adapter, ['pin', 'kernel']],
  ['quote', report.admission, ['plan', 'pin', 'kernel', 'probe']],
  ['admit', report.adapter, ['pin', 'quote']],
  ['source', report.stage, ['pin', 'admit']],
  ['products', report.program, ['plan', 'admit', 'source']],
  ['gate', report.program, ['products', 'admit']],
  ['up', report.program, ['products', 'admit']],
  ['join', report.adapter, ['gate', 'up']],
  ['observe', report.admission, ['join', 'quote']],
  ['publish', report.adapter, ['join', 'observe']],
  ['retire', report.adapter, ['publish']],
  ['trial', report.driver, ['retire']],
  ['observations', comparison, ['trial']],
]);
const turns = pressure.prompts.flatMap((prompt, i) => [
  ['prompt-' + i, kappa(Buffer.from(prompt)), i ? ['request', 'scores-' + (i - 1)] : ['request']],
  ['scores-' + i, pressure.trials[0].turns[i].scoreKappa, ['prompt-' + i, 'provider']],
]);
const conversation = run([
  ['provider', comparison, []],
  ['trace', file('representation-comparison.json'), []],
  ['grant', pressure.driver, ['trace', 'provider']],
  ['request', digest(pressure.request), ['grant']],
  ...turns,
  ['observations', file('leaf-pressure.json'), pressure.prompts.map((_, i) => 'scores-' + i)],
]);
// The live grant and the isolated pressure fixture are distinct policies.
const source = path => file('../'+path);
const packaged = run([
  ['application', model.modelKappa, []],
  ['checkpoint', report.weights, []],
  ['coordinates', report.catalog, ['checkpoint']],
  ['provider', model.facets.desiredState.runtime.patchKappa, ['application','coordinates']],
  ['capacity', source('native/capacity.rs'), ['provider']],
  ['projection', source('native/leaves.patch'), ['provider','capacity']],
  ['telemetry', source('src/host/projections.mjs'), ['projection']],
  ['reference', file('leaf-browser-control.json'), ['checkpoint']],
  ['agreement', file('verification.json'), ['reference','telemetry']],
  ['boundary', file('context-comparison.json'), ['agreement']],
  ['stream', source('tools/compare-packages.mjs'), ['agreement']],
  ['trials', file('package-comparison.json'), ['stream']],
  ['measure', source('tools/observe-projections.mjs'), ['trials','telemetry']],
  ['pressure', file('leaf-pressure.json'), ['checkpoint']],
  ['observation', file('projection-io.json'), ['measure','pressure']],
]);
export const requests = { leaves, conversation, packaged };
if (import.meta.main) console.log(JSON.stringify(requests, null, 2));
