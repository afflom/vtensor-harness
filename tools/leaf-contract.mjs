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
// Preserve the actual model and build identities under which the earlier
// package and its private-worker comparisons ran.
const {paired} = execution.schedule.routed;
const packaged = run([
  ['application', paired.modelKappa, []],
  ['checkpoint', report.weights, []],
  ['coordinates', report.catalog, ['checkpoint']],
  ['provider', paired.patchKappa, ['application','coordinates']],
  ['capacity', source('native/capacity.rs'), ['provider']],
  ['projection', source('native/leaves.patch'), ['provider','capacity']],
  ['telemetry', source('src/host/projections.mjs'), ['projection']],
  ['reference', file('leaf-browser-control.json'), ['checkpoint']],
  ['agreement', file('paired-verification.json'), ['reference','telemetry']],
  ['boundary', file('paired-context.json'), ['agreement']],
  ['stream', source('tools/compare-packages.mjs'), ['agreement']],
  ['trials', file('package-comparison.json'), ['stream']],
  ['measure', source('tools/observe-projections.mjs'), ['trials','telemetry']],
  ['pressure', file('leaf-pressure.json'), ['checkpoint']],
  ['observation', file('projection-io.json'), ['measure','pressure']],
]);
// A shape can be priced on encoded views before a repeated coordinate
// makes the publication experiment eligible. Only joined results survive.
const resolved = run([
  ['application', paired.modelKappa, []],
  ['checkpoint', report.weights, []],
  ['catalog', report.catalog, ['checkpoint']],
  ['basis', execution.rowProgram.grid, []],
  ['ordered', source('prism/products/disclosed.rs'), ['basis','catalog']],
  ['host', paired.patchKappa, ['application']],
  ['wires', source('native/resolve-vector.mjs'), ['host']],
  ['activation-agreement', source('native/check-vector.rs'), ['wires']],
  ['build', source('tools/build-resolved.sh'), ['host','activation-agreement']],
  ['coordinates', source('tools/down.patch'), ['build','catalog','ordered']],
  ['positions', source('tools/positions.patch'), ['coordinates']],
  ['capacity', source('native/capacity.rs'), ['host']],
  ['route', source('native/schedule.rs'), ['coordinates','positions']],
  ['plan', source('tools/leaf-provider.rs'), ['route','capacity','ordered']],
  ['revisit', source('prism/products/eligibility.rs'), ['plan','capacity']],
  ['measure', source('tools/priced-probes.patch'), ['revisit','plan']],
  ['admission', source('prism/products/admission.rs'), ['measure','capacity']],
  ['gate', source('tools/leaf-x86.rs'), ['plan','admission']],
  ['up', source('tools/leaf-x86.rs'), ['plan','admission']],
  ['transform', source('native/pointwise.rs'), ['gate','up','wires']],
  ['down-plan', source('tools/leaf-provider.rs'), ['transform','route','capacity']],
  ['down-price', source('tools/priced-probes.patch'), ['down-plan','revisit','admission']],
  ['down', source('tools/leaf-x86.rs'), ['down-plan','down-price']],
  ['join', source('native/leaves.patch'), ['gate','up','down']],
  ['observe', source('src/host/projections.mjs'), ['join','positions']],
  ['reference', file('package-comparison.json'), ['checkpoint']],
  ['trial', source('tools/measure-resolved.mjs'), ['observe','reference']],
  ['reduce', source('tools/summarize-resolved.mjs'), ['trial']],
  ['evidence', file('resolved-comparison.json'), ['reduce']],
]);
// The accepted reference and the comparison backend are separate
// identities. A successful flow cannot stand in for a numerical check.
const packed = run([
  ['application', paired.modelKappa, []],
  ['weights', report.weights, []],
  ['reference', file('resolved-comparison.json'), ['application','weights']],
  ['coordinates', report.catalog, ['weights']],
  ['basis', execution.rowProgram.grid, []],
  ['signed', source('prism/products/packed.rs'), ['basis','coordinates']],
  ['portable', source('prism/products/packed-fold.rs'), ['signed']],
  ['selector', source('native/packed.rs'), ['signed']],
  ['fold', source('tools/packed.patch'), ['selector','reference']],
  ['arithmetic', source('tools/stage-packed.sh'), ['fold']],
  ['words', source('tools/check-packed.rs'), ['arithmetic','reference']],
  ['cpu', source('native/recall.rs'), ['application']],
  ['exposure', source('prism/products/exposure.rs'), ['cpu']],
  ['grant', source('native/capacity.rs'), ['application']],
  ['price', source('tools/exposure.patch'), ['exposure','grant','reference']],
  ['placement', source('tools/stage-exposure.sh'), ['price','words']],
  ['backend', source('tools/build-packed.sh'), ['placement','arithmetic']],
  ['activation', source('native/resolve-vector.mjs'), ['backend']],
  ['route', source('native/schedule.rs'), ['activation','coordinates']],
  ['gate', source('tools/leaf-x86.rs'), ['route','fold','price']],
  ['up', source('tools/leaf-x86.rs'), ['route','fold','price']],
  ['transform', source('native/pointwise.rs'), ['gate','up','activation']],
  ['down', source('tools/leaf-x86.rs'), ['transform','route','fold','price']],
  ['release', source('tools/exposure.patch'), ['down','price']],
  ['receipt', source('src/telemetry.mjs'), ['release','cpu']],
  ['trial', source('tools/measure-packed.mjs'), ['reference','receipt']],
  ['reduce', source('tools/summarize-packed.mjs'), ['trial','words']],
  ['ordered', source('tools/check-disclosed.rs'), ['portable','words']],
  ['admission', source('tools/check-admission.rs'), ['exposure']],
  ['wasm', source('tools/check-portable.mjs'), ['ordered','admission']],
  ['embedded', source('tools/check-operations.rs'), ['portable','admission']],
  ['observations', file('packed-comparison.json'), ['reduce','wasm','embedded']],
]);
// Shared key/query words expire at the transition boundary. Only the state
// crosses that boundary. The expert coefficient is local to its ordered row.
const radix = run([
  ['reference', file('packed-comparison.json'), []],
  ['activation', source('native/resolve-vector.mjs'), ['reference']],
  ['operands', source('prism/products/ops.rs'), ['activation']],
  ['factor', source('prism/products/radix.rs'), ['operands']],
  ['keys', source('tools/radix.patch'), ['factor']],
  ['queries', source('tools/radix.patch'), ['factor']],
  ['prior', source('native/projection.patch'), ['operands']],
  ['decay', source('prism/products/ops.rs'), ['prior']],
  ['correction', source('prism/products/radix.rs'), ['keys','decay']],
  ['transition', source('tools/radix.patch'), ['correction','prior']],
  ['scores', source('prism/products/radix.rs'), ['queries','transition']],
  ['route', source('native/schedule.rs'), ['activation','scores']],
  ['experts', source('tools/leaf-provider.rs'), ['route']],
  ['coefficient', source('native/pointwise.rs'), ['route']],
  ['weighted', source('tools/radix.patch'), ['experts','coefficient']],
  ['stage', source('tools/stage-radix.sh'), ['scores','weighted']],
  ['words', source('tools/check-radix.rs'), ['stage','reference']],
  ['check', source('tools/check-radix.sh'), ['words']],
  ['scratch', source('tools/radix-hosts.patch'), ['check']],
  ['hosts', source('tools/check-radix-hosts.sh'), ['scratch']],
  ['worker', source('tools/build-radix.sh'), ['stage','check']],
  ['service', source('prism/products/service.rs'), ['experts']],
  ['price', source('tools/service.patch'), ['service','weighted']],
  ['priced', source('tools/stage-service.sh'), ['price','worker']],
  ['measure', source('tools/measure-radix.sh'), ['worker','priced','reference']],
  ['reduce', source('tools/summarize-radix.mjs'), ['measure','hosts']],
  ['observations', file('radix-comparison.json'), ['reduce']],
]);
// A worker trial alone cannot establish the behavior of a sealed API.
// Bind the actual release inputs, guest, deployed-format artifacts and answers.
const production = run([
  ['application',model.modelKappa,[]],
  ['checkpoint',report.weights,[]],
  ['guest',file('emission.json'),['application']],
  ['contract',file('flow.json'),['guest']],
  ['worker-trials',file('radix-flow.json'),['checkpoint']],
  ['adaptations',model.facets.desiredState.runtime.patchKappa,['application','worker-trials']],
  ['recipe',source('native/production.patch'),['adaptations']],
  ['assembly',source('native/assemble.sh'),['recipe']],
  ['backend',execution.schedule.routed.backend,['assembly','checkpoint']],
  ['package',source('native/pack.mjs'),['backend','contract']],
  ['pages',source('pages/overlay.sh'),['contract']],
  ['activations',file('activations.json'),['pages','backend']],
  ['agreement',file('verification.json'),['package','pages','activations']],
  ['memory',file('lifetime.json'),['agreement']],
  ['boundary',file('context-comparison.json'),['agreement']],
  ['overlap',file('replacement.json'),['agreement']],
  ['control',file('paired-verification.json'),['checkpoint']],
  ['predecessor',execution.schedule.routed.delivery.control,['checkpoint']],
  ['routed',file('routed-verification.json'),['predecessor','backend']],
  ['stream',source('tools/measure-fresh.mjs'),['control','routed']],
  ['compare',source('tools/compare-routed.mjs'),['stream']],
  ['answers',file('production-comparison.json'),['compare','routed']],
  ['assessment',source('tools/opencode-report.mjs'),[]],
  ['client',source('tools/check-opencode.mjs'),['routed','assessment']],
  ['untitled',file('opencode.json'),['client']],
  ['turns',file('opencode-titled.json'),['client','untitled']],
  ['trial-graph',JSON.parse(readFileSync(new URL('../prism/opencode-runtime.json',import.meta.url))).modelKappa,['checkpoint']],
  ['trial',file('opencode-runtime.json'),['trial-graph','assessment']],
  ['scheduling',file('extent-flow.json'),['application']],
  ['pipeline',source('test/agent.test.mjs'),['agreement','scheduling']],
  ['browser-guest',source('test/pages.test.mjs'),['agreement','scheduling']],
  ['agent',source('tools/check-fulfillment.mjs'),['pipeline']],
  ['answer',file('answer-trial.json'),['agent']],
  ['acceptance',source('test/production.test.mjs'),['turns','answers','boundary','overlap','memory','trial','answer','browser-guest']],
]);
export const requests = { leaves, conversation, packaged, resolved, packed, radix, production };
if (import.meta.main) console.log(JSON.stringify(requests, null, 2));
