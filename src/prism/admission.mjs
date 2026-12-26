// Runtime binding for the graph and the portable guest emitted by Prism MCP.
// The guest owns transition and credit decisions. The host measures actual units.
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
  if (!validation.complete || !validation.semanticValid || !wasm.conforms ||
      address(graph) !== root || validation.modelKappa !== root || receipt.sourceModelKappa !== root ||
      receipt.target !== graph.uri || wasm.modelKappa !== root ||
      kappa(bytes) !== receipt.outputBlake3 || wasm.blake3 !== receipt.outputBlake3) {
    throw new Error('Prism graph or guest identity mismatch');
  }
  const guest = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  const embedded = new Uint8Array(guest.memory.buffer, guest.model_kappa_ptr(), guest.model_kappa_len());
  if (new TextDecoder().decode(embedded) !== root || guest.facet_bitmask() !== validation.facetBitmask) {
    throw new Error('Prism guest is bound to another model');
  }
  if (!runs?.length || !runs.some(run => run.executionResult.x >= 0 && run.executionResult.kappaEval < 0) ||
      !runs.some(run => run.executionResult.x >= 0 && run.executionResult.kappaEval >= 0)) throw new Error('Incomplete Prism replay');
  for (const run of runs) {
    const v = run.executionResult;
    if (run.status !== 'executed' || run.emissionReceipt.outputBlake3 !== wasm.blake3 ||
        run.emissionReceipt.sourceModelKappa !== root || run.modelKappa !== root || run.wasmBlake3 !== wasm.blake3 ||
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
  const steps = uml.transitions.slice(0, -1);
  if (body.steps.length !== steps.length || body.totalSteps !== steps.length ||
      body.steps.some((step, i) => step.id !== steps[i].event ||
        canonicalJson(step.requires) !== canonicalJson(i ? [steps[i-1].event] : [])) ||
      body.credits !== desiredState.flowControl.initialCredits || body.state !== 'Queued' ||
      !(body.minCredits > 0 && body.minCredits <= body.credits && body.credits <= body.maxCredits) ||
      verification.admissionKernelVersion !== emission.wasm.admissionKernelVersion ||
      body.admissionKernelVersion !== verification.admissionKernelVersion ||
      !verification.verified || verification.contradictions.length ||
      address(body) !== checkpointKappa || emissionReceipt.outputBlake3 !== checkpointKappa ||
      body.steps[0]?.payloadKappa !== modelKappa ||
      body.steps.slice(1).some(step => step.payloadKappa !== emission.wasm.blake3)) {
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
  verifiedFlow: policy.steps[0].payloadKappa === modelKappa,
});

export function browserDecision(action, observations) {
  const { api, health } = model.facets;
  const { selector, accepted } = health.facetAdmission;
  const { mask, failures } = evaluateContracts(api.browser, action, { ...observations, ...boundEvidence });
  const allowed = guest.kappa_eval(selector, mask) === accepted;
  if (allowed !== (failures.length === 0)) throw new Error('Prism guest and host evidence disagree');
  return { action, mask, failures, allowed };
}

export function debit(dimension, available, requested) {
  if (!Object.hasOwn(cost.dimensions, dimension) ||
      ![available, requested].every(v => Number.isSafeInteger(v) && v >= 0 && v <= 0x7fffffff)) {
    throw new RangeError('Invalid Prism charge for ' + dimension);
  }
  const remaining = guest.kappa_eval(available, requested);
  if (remaining === cost.denied) throw new RangeError('Prism budget exceeded for ' + dimension);
  return remaining;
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
