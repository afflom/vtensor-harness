// Runtime binding for the graph and the portable guest emitted by Prism MCP.
// The guest owns transition and credit decisions. The host measures actual units.
import { equalKappa, graphDelta, policyFor, lanes, missingMasks, substrateKappa } from './simd.mjs';
import { validateFacets, evaluateContracts } from './facets.mjs';
import model from '../../prism/harness-model.json' with { type: 'json' };
import flow from '../../prism/flow.json' with { type: 'json' };
import emission from '../../prism/emission.json' with { type: 'json' };
import { canonicalJson } from '../../node_modules/prism-code/src/archive.mjs';
import { kappa } from '../../node_modules/prism-code/src/blake3.mjs';

const utf8 = new TextEncoder();
export const address = value => kappa(utf8.encode(canonicalJson(value)));
export const modelKappa = model.modelKappa;

export function bindGuest(source, artifact) {
  const { modelKappa: root, ...graph } = source;
  const { validation, wasm, runs } = artifact;
  const receipt = wasm.emissionReceipt;
  const bytes = Uint8Array.from(atob(wasm.wasmBase64), c => c.charCodeAt(0));
  if (!graphDelta({
    parent: equalKappa(address(graph), root) && equalKappa(validation.modelKappa, root),
    admission: validation.complete === true && validation.semanticValid === true && wasm.conforms === true,
    provenance: equalKappa(receipt.sourceModelKappa, root) && receipt.target === graph.uri &&
      equalKappa(wasm.modelKappa, root),
    closure: equalKappa(kappa(bytes), receipt.outputBlake3) && equalKappa(wasm.blake3, receipt.outputBlake3) &&
      equalKappa(graph.facets.desiredState.execution.simd.bundleKappa, substrateKappa),
  })) {
    throw new Error('Prism graph or guest identity mismatch');
  }
  const guest = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  const embedded = new Uint8Array(guest.memory.buffer, guest.model_kappa_ptr(), guest.model_kappa_len());
  if (!equalKappa(new TextDecoder().decode(embedded), root) || guest.facet_bitmask() !== validation.facetBitmask) {
    throw new Error('Prism guest is bound to another model');
  }
  if (!runs?.length || !runs.some(run => run.executionResult.x >= 0 && run.executionResult.kappaEval < 0) ||
      !runs.some(run => run.executionResult.x >= 0 && run.executionResult.kappaEval >= 0)) throw new Error('Incomplete Prism replay');
  for (const run of runs) {
    const v = run.executionResult;
    if (run.status !== 'executed' || !equalKappa(run.emissionReceipt.outputBlake3, wasm.blake3) ||
        !equalKappa(run.emissionReceipt.sourceModelKappa, root) || !equalKappa(run.modelKappa, root) || !equalKappa(run.wasmBlake3, wasm.blake3) ||
        guest.kappa_eval(v.x, v.y) !== v.kappaEval || guest.uml_step(v.state, v.event) !== v.nextState) {
      throw new Error('Prism MCP replay diverged');
    }
  }
  validateFacets(source, artifact, guest);
  return guest;
}

// The verified checkpoint is a dependency and credit template. Each local
// operation gets its own state. No user data or session is sent to the MCP.
export function bindFlow({ checkpoint, verification }) {
  const { checkpointKappa, emissionReceipt, ...body } = checkpoint;
  const { desiredState, uml } = model.facets;
  const { steps: path, terminals } = desiredState.execution.sequence;
  const steps = path.map(event => uml.transitions.find(t => t.event === event));
  for (const [outcome, edges] of Object.entries(terminals)) {
    for (const [from,event] of Object.entries(edges)) {
      if (!uml.transitions.some(t => t.from === from && t.to === uml.initialState && t.event === event)) {
        throw Error('Invalid Prism settlement for ' + outcome);
      }
    }
  }
  if (body.steps.length !== steps.length || body.totalSteps !== steps.length ||
      body.steps.some((step, i) => step.id !== steps[i].event ||
        canonicalJson(step.requires) !== canonicalJson(i ? [steps[i-1].event] : [])) ||
      body.credits !== desiredState.flowControl.initialCredits || body.state !== 'Queued' ||
      !(body.minCredits > 0 && body.minCredits <= body.credits && body.credits <= body.maxCredits) ||
      verification.admissionKernelVersion !== emission.wasm.admissionKernelVersion ||
      body.admissionKernelVersion !== verification.admissionKernelVersion ||
      !verification.verified || verification.contradictions.length ||
      !equalKappa(address(body), checkpointKappa) || !equalKappa(emissionReceipt.outputBlake3, checkpointKappa) ||
      !equalKappa(body.steps[0]?.payloadKappa, modelKappa) ||
      body.steps.slice(1).some(step => !equalKappa(step.payloadKappa, emission.wasm.blake3))) {
    throw new Error('Prism checkpoint mismatch');
  }
  return body;
}

const guest = bindGuest(model, emission);
export const policy = bindFlow(flow);
export const checkpointKappa = flow.checkpoint.checkpointKappa;
const { cost } = model.facets.desiredState;
const { umlEventIndex } = emission.wasm;

// These witnesses require both MCP validation and local guest replay above.
// A browser caller cannot substitute its own values for them.
const boundEvidence = Object.freeze({
  closedProcessLinks: emission.validation.semanticChecks.oplLinksClosed,
  transitionTable: emission.validation.semanticChecks.umlStatesClosed && emission.validation.semanticChecks.umlReachable,
  catalogClosure: emission.validation.semanticChecks.standardsCatalogClosed,
  portableGuest: emission.wasm.portableOpcodesOnly && emission.wasm.zeroForbiddenOpcodes,
  verifiedFlow: equalKappa(policy.steps[0].payloadKappa, modelKappa),
});

const browserPolicy = policyFor(model.facets.authorization.browserGrants, model.facets.api.browser.operations);
const nativePolicy = policyFor(model.facets.authorization.nativeGrants, model.facets.api.native.operations);

export function browserDecision(action, observations) {
  const subject = observations?.explicitRequest === true ? 'humanStakeholder' : 'machineStakeholder';
  return decide(model.facets.api.browser, action, observations, browserPolicy(subject, action));
}

export function nativeDecision(action, observations) {
  return decide(model.facets.api.native, action, observations, nativePolicy('machineStakeholder', action));
}

function decide(target, action, observations, operationGrant) {
  const { health } = model.facets;
  const { selector, accepted } = health.facetAdmission;
  const { mask, failures } = evaluateContracts(target, action, {
    ...observations, ...boundEvidence, operationGrant,
  });
  // Both targets are API contracts of the same application prism.
  const [missingMask] = missingMasks([0], [mask]);
  const allowed = guest.kappa_eval(selector, mask) === accepted;
  if (missingMask !== (health.facetAdmission.requiredMask ^ mask) ||
      allowed !== (missingMask === 0) || allowed !== (failures.length === 0)) {
    throw new Error('Prism guest, SIMD and host evidence disagree');
  }
  return { action, mask, missingMask, failures, allowed, lanes, substrateKappa };
}

export function debit(dimension, available, requested) {
  if (!Object.hasOwn(cost.dimensions, dimension) ||
      ![available, requested].every(v => Number.isSafeInteger(v) && v >= 0)) {
    throw new RangeError('Invalid Prism charge for ' + dimension);
  }
  // Guest arguments are signed i32. A low limb plus the borrow and
  // a compensating radix must both fit without using the facet selector.
  const radix = 2 ** 30;
  let balance = 0, place = 1, borrow = 0;
  do {
    const credit = available % radix;
    const charge = requested % radix + borrow;
    let residual = guest.kappa_eval(credit, charge);
    borrow = Number(residual === cost.denied);
    if (borrow) residual = guest.kappa_eval(credit + radix, charge);
    balance += residual * place;
    place *= radix;
    available = Math.floor(available / radix);
    requested = Math.floor(requested / radix);
  } while (available || requested);
  if (borrow) throw new RangeError('Prism budget exceeded for ' + dimension);
  return balance;
}

export function operation() {
  let state = guest.uml_initial_state();
  const confirmed = new Set();
  return event => {
    const step = policy.steps.find(s => s.id === event);
    if (step?.requires.some(id => !confirmed.has(id))) throw new Error('Invalid Prism transition for ' + event);
    if (!Object.hasOwn(umlEventIndex, event)) throw new Error('Unknown Prism event');
    const next = guest.uml_step(state, umlEventIndex[event]);
    if (next < 0) throw new Error('Invalid Prism transition for ' + event);
    state = next;
    if (step) confirmed.add(step.id);
    else confirmed.clear();
    return state;
  };
}
