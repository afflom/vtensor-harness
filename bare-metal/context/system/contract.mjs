import {bindBoard} from './board.mjs';
import {providerIdentity,realize} from './realize.mjs';
import {arithmetic} from './numerics.mjs';
import {resolveProjection,lowerProjection} from './projections.mjs';
// Verify a Console admission and its executable projection before linking.
// The harness owns the facet ABI, canonical encoding and SIMD predicates.
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

export async function runtimeCompiler(harness) {
  const load = name => import(pathToFileURL(join(harness, name)));
  const {canonicalJson} = await load('node_modules/prism-code/src/archive.mjs');
  const {kappa} = await load('node_modules/prism-code/src/blake3.mjs');
  const {equalKappa, graphDelta, facetBits, policyFor, substrateKappa} = await load('src/prism/simd.mjs');
  const required = Object.values(facetBits).reduce((mask, bit) => mask | bit, 0);
  const unique = list => {
    assert.ok(list.length && list.every(s => typeof s === 'string' && s.trim()));
    assert.equal(new Set(list).size, list.length, 'duplicate symbol');
    return list;
  };
  function admit({admission: a, surface: s}) {
    const {modelKappa, ...model} = a.prismModel;
    const {facets, uri} = model;
    const r = s.emissionReceipt;
    const bytes = Buffer.from(s.bodyBase64, 'base64');
    assert.equal(bytes.toString('base64'), s.bodyBase64);
    assert.equal(bytes.length, s.bytes);
    assert.ok(graphDelta({
      parent: equalKappa(kappa(Buffer.from(canonicalJson(model))), modelKappa)
        && equalKappa(a.modelKappa, modelKappa),
      admission: [a.ok, a.complete, a.structuralComplete, a.semanticValid,
        a.validatedOriginalInput, s.conforms, s.emitted, s.rendered, s.isBinary].every(x => x === true)
        && a.templateGenerated === false && s.refused === false,
      provenance: equalKappa(r.sourceModelKappa, modelKappa) && equalKappa(s.modelKappa, modelKappa)
        && r.target === uri && s.prismUri === uri,
      closure: equalKappa(kappa(bytes), s.blake3) && equalKappa(s.blake3, r.outputBlake3)
    }), 'unbound Prism admission or artifact');
    assert.equal(r.type, 'uor.emission-receipt.v1');
    assert.equal(s.mediaType, 'application/wasm');
    assert.equal(s.contentType, s.mediaType);
    assert.equal(s.admissionKernelVersion, a.admissionKernelVersion);
    for (const key of ['origin','emittedVia','graphqlOp','specVersion','admissionKernelVersion','mediaType']) {
      assert.ok(s[key] && s[key] === r[key], 'inconsistent emission ' + key);
    }
    assert.deepEqual(a.missingFacets, []);
    assert.deepEqual(a.contradictions, []);
    assert.ok(Object.keys(a.semanticChecks).length && Object.values(a.semanticChecks).every(v => v === true));
    assert.deepEqual(Object.keys(facets).sort(), Object.keys(facetBits).sort());
    const module = new WebAssembly.Module(bytes);
    assert.deepEqual(WebAssembly.Module.imports(module), []);
    const g = new WebAssembly.Instance(module).exports;
    const embedded = new Uint8Array(g.memory.buffer, g.model_kappa_ptr(), g.model_kappa_len());
    assert.ok(equalKappa(new TextDecoder('utf8',{fatal:true}).decode(embedded),modelKappa), 'guest model mismatch');
    const {health:{facetAdmission: rule}, uml, opl, desiredState, api, authorization, standardsProfile} = facets;
    assert.equal(desiredState.version, model.version);
    assert.equal(api.uri, uri);
    assert.equal(api.transport, 'uart');
    assert.deepEqual([...unique(standardsProfile.standards)].sort(),
                     [...unique(standardsProfile.referencedStandards)].sort());
    for (const mask of [model.facetBitmask, a.facetBitmask, rule.requiredMask, g.facet_bitmask()]) {
      assert.equal(mask, required);
    }
    assert.notEqual(rule.accepted, rule.denied);
    assert.equal(g.kappa_eval(rule.selector,required), rule.accepted, 'complete facet set denied');
    for (const [facet,bit] of Object.entries(facetBits)) {
      assert.equal(g.kappa_eval(rule.selector,required ^ bit), rule.denied, 'missing facet accepted ' + facet);
    }
    assert.equal(g.opl_object_count(), unique(opl.objects).length);
    assert.equal(g.opl_process_count(), unique(opl.processes).length);
    assert.equal(g.opl_link_count(), opl.links.length);
    assert.deepEqual(Object.keys(desiredState.lifetimes).sort(), [...opl.objects].sort());
    for (const obj of opl.objects) {
      assert.ok(desiredState.lifetimes[obj]?.trim() && opl.links.some(l => l.to === obj), obj);
    }
    for (const l of opl.links) assert.ok(opl.processes.includes(l.from) && opl.objects.includes(l.to));
    const states = unique(uml.states);
    const events = [...new Set(uml.transitions.map(t => t.event))];
    const permits = policyFor(authorization.grants,unique(api.operations));
    for (const op of api.operations) {
      assert.ok(events.includes(op) && permits('machineStakeholder', op), 'ungranted operation ' + op);
    }
    assert.equal(g.uml_state_count(), states.length);
    assert.ok(states.includes(uml.initialState));
    assert.equal(g.uml_initial_state(), states.indexOf(uml.initialState));
    const cells = states.map(() => events.map(() => -1));
    for (const {from,event,to} of uml.transitions) {
      assert.ok(states.includes(from) && states.includes(to));
      const row = cells[states.indexOf(from)], j = events.indexOf(event);
      assert.equal(row[j], -1, 'ambiguous transition');
      row[j] = states.indexOf(to);
    }
    for (const [i,row] of cells.entries()) {
      for (const [j,next] of row.entries()) assert.equal(g.uml_step(i,j), next, 'UML divergence');
    }
    return {modelKappa, states, events, initial:uml.initialState, cells, execution:desiredState.execution};
  }
  return {admit, kappa, substrateKappa};
}

// Exercise the actual pinned no_std implementation. Check named events,
// the default state and unchanged state on every refusal, including those
// absent from the public API. A matching table substring is insufficient.
export function replay({states, events, initial, cells}, source) {
  const variants = events.map(e => e[0].toUpperCase()+e.slice(1));
  assert.equal(new Set(variants).size, variants.length);
  for (const id of [...states,...variants]) assert.match(id,/^[A-Za-z][A-Za-z0-9_]*$/);
  const dir = mkdtempSync(join(tmpdir(), 'prism-replay-'));
  try {
    const rust = join(dir,'replay.rs'), bin = join(dir,'replay');
    const program = [
      'mod sdk {', source, '}', 'use sdk::{State,Event};', 'fn main() {',
      'assert_eq!(State::default(), State::'+initial+');',
      'let states = ['+states.map(s=>'State::'+s).join(',')+'];',
      'let events = ['+variants.map(e=>'Event::'+e).join(',')+'];',
      'let expected = '+JSON.stringify(cells)+';',
      'for (i,&from) in states.iter().enumerate() {',
      ' for (j,&event) in events.iter().enumerate() {',
      '  let mut current = from;',
      '  let next = usize::try_from(expected[i][j]).ok().map(|n| states[n]);',
      '  assert_eq!(current.step(event), next.map(|_| ()));',
      '  assert_eq!(current, next.unwrap_or(from));',
      ' }', '}', '}'
    ];
    writeFileSync(rust,program.join('\n'));
    execFileSync('rustc',['--edition=2021',rust,'-o',bin],{stdio:'inherit'});
    execFileSync(bin,[],{stdio:'inherit'});
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}

// The full decoder links additional numerical capabilities. Independent
// providers use the same admission without loading any decoder code or weights.
export async function compiler(harness) {
  const runtime=await runtimeCompiler(harness);
  const projection=await resolveProjection(harness);
  const pins=JSON.parse(readFileSync(new URL('../checks/provider.json',import.meta.url)));
  return {...runtime,linkDecoder(board,arithmetic,evidence) {
    const graph=runtime.admit(evidence);
    assert.equal(graph.modelKappa,pins.decoder,'unreleased decoder');
    return realize(board,arithmetic,graph,projection,providerIdentity(runtime.kappa),bindBoard(runtime,board),runtime.kappa);
  },linkArithmetic(board,evidence) {
    const graph=runtime.admit(evidence);
    assert.equal(graph.modelKappa,pins.arithmetic,'unreleased arithmetic');
    assert.equal(graph.execution.constants.minimum,projection.minimum,'conditioning law mismatch');
    return {id:graph.modelKappa,source:arithmetic(board,graph),execution:graph.execution};
  },admit(evidence) {
    const graph=runtime.admit(evidence);
    const dispatch=lowerProjection(graph.execution.projection,projection);
    return {...graph,dispatch};
  }};
}
