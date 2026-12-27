// One verified transition table for the browser, native dispatcher and firmware.
import evidence from '../../prism/provider.json' with {type:'json'};
import { kappa } from '../../node_modules/prism-code/src/blake3.mjs';
import { canonicalJson } from '../../node_modules/prism-code/src/archive.mjs';

export function bindLifecycle({prismModel,validation,wasm,runs}) {
  const {modelKappa,...body} = prismModel;
  const bytes = Uint8Array.from(atob(wasm.wasmBase64), c=>c.charCodeAt(0));
  const {umlStateIndex:states,umlEventIndex:events,emissionReceipt:receipt} = wasm;
  const {uml} = body.facets;
  if (body.facets.api.uri !== body.uri || !validation.complete || !validation.semanticValid || validation.contradictions.length ||
      kappa(new TextEncoder().encode(canonicalJson(body))) !== modelKappa ||
      validation.modelKappa !== modelKappa || wasm.modelKappa !== modelKappa ||
      receipt.sourceModelKappa !== modelKappa || receipt.outputBlake3 !== wasm.blake3 ||
      kappa(bytes) !== wasm.blake3 || !wasm.conforms || !wasm.zeroForbiddenOpcodes)
    throw Error('Unverified provider lifecycle');
  const guest = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  if (guest.uml_initial_state() !== states[uml.initialState] ||
      guest.uml_state_count() !== uml.states.length || Object.keys(events).length !== new Set(uml.transitions.map(t=>t.event)).size)
    throw Error('Provider lifecycle shape mismatch');
  for (const [state,s] of Object.entries(states)) for (const [event,e] of Object.entries(events)) {
    const edge = uml.transitions.find(t=>t.from===state && t.event===event);
    const expected = edge ? states[edge.to] : -1;
    if (guest.uml_step(s,e)!==expected || (edge && !runs.some(r=>r.modelKappa===modelKappa &&
        r.wasmBlake3===wasm.blake3 && r.status==='executed' && r.executionResult.state===s &&
        r.executionResult.event===e && r.executionResult.nextState===expected)))
      throw Error('Unverified provider transition');
  }
  return {modelKappa,states,events,guest,uml};
}
export const lifecycle = bindLifecycle(evidence);

export function providerScope(transition = ()=>{}) {
  return executionScope(lifecycle,transition);
}

export function executionScope({guest,events,uml},transition=()=>{}) {
  let current=guest.uml_initial_state();
  return {
    get state() { return uml.states[current]; },
    step(event) {
      const next=Object.hasOwn(events,event) ? guest.uml_step(current,events[event]) : -1;
      if (next<0) throw Error('Prism refused '+event+' in '+uml.states[current]);
      current=next;
      transition(event,uml.states[next]);
    }
  };
}
