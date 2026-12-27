import { facetBits } from './simd.mjs';

// Bit identities belong to the Prism manifest, independent of list order.
export function validateFacets(model, { validation, wasm, runs }, guest) {
  const { api, opl, uml, desiredState, standardsProfile, health } = model.facets;
  const targets=Object.entries(api).filter(([name])=>Object.hasOwn(desiredState.execution,name+'Graph'));
  const bridges=targets.filter(([,binding])=>binding.profile===desiredState.runtime.profile);
  const endpoints=desiredState.execution.endpoints;
  const admission = health.facetAdmission;

  const fail = reason => { throw new Error('Prism facet contract mismatch: ' + reason); };
  if (desiredState.version !== model.version) fail('version');
  if (!bridges.length || !bridges.every(([,binding])=>
      [desiredState.execution.projectionQuote,desiredState.execution.benchmark].every(
        name=>binding.bridgeExports?.includes(name)))) fail('bridge');
  for (const [target,{contracts,operations}] of targets) {
    if (!endpoints[target] || !opl.links.some(l=>l.to===endpoints[target])) fail('endpoint');
    const names = new Set(contracts.map(c => c.facet));
    const grants = model.facets.authorization[target + 'Grants'];
    if (operations.some(op => !grants.some(g => g.resource === op))) fail(target);
    if (names.size !== contracts.length || names.size !== Object.keys(model.facets).length ||
        contracts.some(c => !Object.hasOwn(model.facets, c.facet) || !Object.hasOwn(facetBits, c.facet)) ||
        admission.requiredMask !== 2 ** contracts.length - 1 ||
        admission.requiredMask !== model.facetBitmask || admission.requiredMask !== guest.facet_bitmask() ||
        admission.selector >= 0 || admission.denied !== desiredState.cost.denied ||
        admission.accepted === admission.denied ||
        api.uri !== model.uri || !operations.length || new Set(operations).size !== operations.length ||
        contracts.some(c => Object.keys(c.on ?? {}).some(key => !operations.includes(key)))) fail('api');
    for (const { facet, all = [], on = {} } of contracts) {
      const checks = [...all, ...Object.values(on).flat()];
      if (!checks.length || checks.some(k => typeof k !== 'string' || !k)) fail(facet);
    }
  }
  if (!validation.validatedOriginalInput || validation.templateGenerated ||
      !validation.structuralComplete || validation.missingFacets.length || validation.contradictions.length ||
      !['facetsNonEmpty','umlStatesClosed','umlReachable','oplLinksClosed','standardsCatalogClosed',
        'uriAndSemverValid','controlsBound'].every(k => validation.semanticChecks[k] === true)) fail('MCP validation');
  if (validation.admissionKernelVersion !== wasm.admissionKernelVersion || !wasm.compiled ||
      wasm.refused !== false || !wasm.portableOpcodesOnly || !wasm.zeroForbiddenOpcodes ||
      wasm.emissionReceipt.emittedVia !== api.transport + '#execute_graphql' ||
      !standardsProfile.referencedStandards.includes(wasm.standard) ||
      !standardsProfile.referencedStandards.includes(model.facets.aesthetics.tokenSet) ||
      standardsProfile.referencedStandards.some(s => !standardsProfile.standards.includes(s))) fail('standardsProfile');
  if (guest.opl_link_count() !== opl.links.length || guest.opl_process_count() !== opl.processes.length ||
      guest.opl_object_count() !== opl.objects.length ||
      opl.links.some(l => !opl.processes.includes(l.from) || !opl.objects.includes(l.to))) fail('opl');
  const { umlStateIndex: states, umlEventIndex: events } = wasm;
  if (guest.uml_state_count() !== uml.states.length || guest.uml_initial_state() !== states[uml.initialState] ||
      uml.states.some((s,i) => states[s] !== i) || uml.transitions.some((t,i) => events[t.event] !== i) ||
      Object.keys(events).length !== uml.transitions.length) fail('uml');
  for (const from of uml.states) {
    for (const [event, index] of Object.entries(events)) {
      const edge = uml.transitions.find(t => t.from === from && t.event === event);
      if (guest.uml_step(states[from], index) !== (edge ? states[edge.to] : -1)) fail('uml');
    }
  }
  for (const mask of [admission.requiredMask, ...Object.keys(model.facets).map(facet => admission.requiredMask ^ facetBits[facet])]) {
    const expected = mask === admission.requiredMask ? admission.accepted : admission.denied;
    if (!runs.some(({ executionResult: r }) => r.x === admission.selector && r.y === mask && r.kappaEval === expected)) {
      fail('missing MCP evidence vector');
    }
  }
}

export function evaluateContracts(browser, action, observations) {
  if (!browser.operations.includes(action)) throw new Error('Unknown Prism operation');
  let mask = 0;
  const failures = [];
  browser.contracts.forEach(({ facet, all = [], on = {} }) => {
    const missing = [...all, ...(on[action] ?? [])].filter(check =>
      !Object.hasOwn(observations, check) || observations[check] !== true);
    if (missing.length) failures.push({ facet, missing });
    else mask |= facetBits[facet];
  });
  return { mask, failures };
}
