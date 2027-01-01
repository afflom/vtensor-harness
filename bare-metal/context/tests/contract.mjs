// Run without model weights. Exercise the same verifier used for linking.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compiler,replay} from '../system/contract.mjs';

const harness = resolve(process.env.HARNESS || '../..');
const {canonicalJson} = await import(pathToFileURL(resolve(harness,'node_modules/prism-code/src/archive.mjs')));
const {admit,kappa,linkArithmetic,linkDecoder}=await compiler(harness);
const evidence=JSON.parse(fs.readFileSync('system/console.json'));
const sdk=fs.readFileSync('../inputs/products/lifecycle.rs','utf8');
const contract=admit(evidence);
replay(contract,sdk);
const {states,events,cells}=contract;
const accepted=cells.flat().filter(n=>n>=0).length;
console.log('Verified',accepted,'transitions and',states.length*events.length-accepted,'refusals in Wasm and Rust');
function refuse(reason,edit) {
  const copy=structuredClone(evidence);
  edit(copy.admission,copy.surface);
  assert.throws(()=>admit(copy),reason);
  console.log('Refused',reason);
}
refuse('unchecked input',a=>a.validatedOriginalInput=false);
refuse('failed semantic decision',a=>a.semanticValid=false);
refuse('contradictory evidence',a=>a.contradictions.push('inconsistent'));
refuse('incomplete facets',a=>a.missingFacets.push('uml'));
refuse('invalid semantic witness',a=>a.semanticChecks.controlsBound=false);
refuse('stale model',a=>a.prismModel.title+=' changed');
refuse('different kernel',(a,s)=>s.admissionKernelVersion+=' changed');
refuse('different target',(a,s)=>s.emissionReceipt.target+='/other');
refuse('refused emission',(a,s)=>s.refused=true);
refuse('inconsistent byte length',(a,s)=>s.bytes++);
refuse('inconsistent facet mask',a=>a.facetBitmask=0);
refuse('altered artifact',(a,s)=>{
  const bytes=Buffer.from(s.bodyBase64,'base64');
  bytes[bytes.length-1]^=1;
  s.bodyBase64=bytes.toString('base64');
});
refuse('retargeted guest with matching outer labels',(a,s)=>{
  const {modelKappa:_,...model}=a.prismModel;
  model.title+=' changed';
  const root=kappa(Buffer.from(canonicalJson(model)));
  a.prismModel={...model,modelKappa:root};
  a.modelKappa=s.modelKappa=s.emissionReceipt.sourceModelKappa=root;
});

import {lowerProjection,resolveProjection} from '../system/projections.mjs';
const projection=evidence.admission.prismModel.facets.desiredState.execution.projection;
const domain=await resolveProjection(harness);
assert.equal(lowerProjection(projection,domain),contract.dispatch);
function rejectProjection(reason,edit) {
  const copy=structuredClone(projection);
  edit(copy);
  assert.throws(()=>lowerProjection(copy,domain),reason);
  console.log('Refused',reason);
}
for(const field of ['provider','settlement','activation','reduction'])
  rejectProjection('stale '+field,p=>p.domain[field]=null);
rejectProjection('false affine reduction',p=>p.domain.consumers.SignedSix.reduction=p.domain.consumers.AffineFour.reduction);
rejectProjection('wrong activation',p=>p.domain.consumers.Indexed.packet=p.domain.consumers.Plain.packet);
rejectProjection('missing binding',p=>delete p.binding.Q8);
rejectProjection('duplicate consumer',p=>p.binding.Q5_K=p.binding.Q4_K);
rejectProjection('unknown format',p=>p.binding.Other='Plain');
rejectProjection('live probe',p=>p.sharing.probe=true);
rejectProjection('shared accumulator',p=>p.sharing.accumulator='activation');
rejectProjection('permuted wire methods',p=>{
  [p.binding.Q4_K,p.binding.Q6_K]=[p.binding.Q6_K,p.binding.Q4_K];
});

import {link as bind,frameProgram as makeFrame} from '../system/operators.mjs';
import {decoderABI,decoderPrograms as decodeGraph,emitDecoder as emitGraph,
        footprint,sharedRuns as runs} from '../system/scope.mjs';
import {lower} from '../system/workloads.mjs';
import {frameABI} from '../system/operators.mjs';
const {relations}=domain;
const runtime=await runtimeCompiler(harness);
const signal=runtime.admit(JSON.parse(fs.readFileSync('examples/signal.json')));
assert.equal(signal.modelKappa,fs.readFileSync('examples/signal.kappa','utf8').trim());
const physical=bindBoard(runtime,contract);
const receipt=JSON.parse(fs.readFileSync('system/decoder.json'));
const admittedDecoder=runtime.admit(receipt).execution;
const scope=admittedDecoder.equivalence.substitutions.scope.domain;
const pathPlan=admittedDecoder.runtime.sequence;
const decoderPrograms=m=>decodeGraph(m,relations,scope,pathPlan);
const providers={signal:frameABI(signal.execution,kappa,physical.execution.frames),decoder:decoderABI(relations,scope)};
const link=(models,provider,entries)=>bind(models,provider,entries,providers);
const models=contract.execution.workloads;
const qwen=decoderPrograms(models);
assert.deepEqual(qwen.get('state_only').calls,['prepare_attention','advance_state']);
assert.deepEqual(qwen.get('stage_output').calls,
  ['prepare_attention','advance_state','apply_attention','prepare_feed','feed','apply_feed']);
assert.deepEqual(qwen.get('expert_output').calls,['paired_projection','gated_product','down_projection']);
const permuted=structuredClone(models);
for(const graph of Object.values(permuted)) graph.nodes.reverse();
assert.deepEqual(decoderPrograms(permuted),qwen);
assert.deepEqual(link(models,'signal',['moments']).get('energy').calls,['dot']);
const twice={
  inputs:{samples:'samples'},
  nodes:[
    [['value'],'subtract','x','y'],
    [['x'],'sum','samples'],
    [['y'],'sum','samples']
  ], observations:{observe:'value'}
};
assert.deepEqual(lower(twice,providers.signal).get('observe').calls,['sum','subtract']);
const ordered=structuredClone(models.moments);
ordered.nodes.at(-1).splice(2,2,'squared','power');
assert.notEqual(lower(ordered,providers.signal).get('variation').source,
                lower(models.moments,providers.signal).get('variation').source);
console.log('Verified observation pruning, dependency order, pure sharing and ordered arguments');
function rejectGraph(reason,model,edit,pattern) {
  const graph=structuredClone(models[model]);
  edit(graph);
  const provider=model==='moments'?providers.signal:providers.decoder;
  assert.throws(()=>lower(graph,provider),pattern,reason);
  console.log('Refused',reason);
}
rejectGraph('unbound input','expert',g=>g.nodes[0][2]='ghost',/unbound dependency/);
rejectGraph('unbound result','expert',g=>g.observations.expert_output='ghost',/unbound dependency/);
rejectGraph('ungranted operation','expert',g=>g.nodes[1][1]='toString',/ungranted operation/);
rejectGraph('unknown type','stage',g=>g.inputs.frame='raw',/unknown type/);
rejectGraph('wrong arity','stage',g=>g.nodes[0].pop(),/argument arity/);
rejectGraph('wrong result arity','stage',g=>g.nodes[0][0].pop(),/result arity/);
rejectGraph('swapped expert roles','expert',g=>g.nodes[1].splice(2,2,'up','gate'),/incompatible port/);
rejectGraph('duplicate output','expert',g=>g.nodes[1][0][0]='gate',/multiple definitions/);
rejectGraph('self dependency','moments',g=>g.nodes.at(-1)[2]='variation',/cyclic dependency/);
rejectGraph('unobservable work','moments',g=>g.nodes.push([['waste'],'sum','samples']),/without observation/);
rejectGraph('linear use twice','stage',g=>{
  g.nodes.push([['second','otherValues'],'advance_state','prepared','normalized']);
  g.nodes[2][2]='second';
},/multiple owners/);
assert.throws(()=>link(models,'signal',['stage']),/unknown type/);
assert.throws(()=>link(models,'decoder',['stage','stage']),/ambiguous observation/);

// Validate the caller's type contract even when an alternative graph is
// internally consistent and every action is available.
const frameProgram=(...args)=>makeFrame(...args,providers);
function refuseBinding(reason,run,pattern) {
  assert.throws(run,pattern,reason);
  console.log('Refused',reason);
}
const swapped=structuredClone(models);
[swapped.stage.observations.state_only,swapped.stage.observations.stage_output]=
  [swapped.stage.observations.stage_output,swapped.stage.observations.state_only];
refuseBinding('exchanged decoder roots',()=>decoderPrograms(swapped),/wrong provider result/);
const absent=structuredClone(models);
delete absent.stage.observations.state_only;
refuseBinding('missing causal observation',()=>decoderPrograms(absent),/incomplete provider entry/);
const extra=structuredClone(models);
extra.moments.inputs.extra='samples';
refuseBinding('dead input',()=>link(extra,'signal',['moments']),/input without observation/);
extra.moments.nodes[2][3]='extra';
refuseBinding('wrong frame signature',()=>link(extra,'signal',['moments']),/wrong provider inputs/);
const raw=structuredClone(models);
raw.moments.observations.raw='samples';
refuseBinding('unreduced frame result',()=>link(raw,'signal',['moments']),/wrong provider result/);
refuseBinding('decoder on diskless interface',
  ()=>frameProgram(models,'decoder','stage','stage_output'),/no diskless frame/);
assert.deepEqual(link(permuted,'signal',['moments']),link(models,'signal',['moments']));
const alternative=structuredClone(models);
alternative.moments.observations.match='energy';
assert.deepEqual(frameProgram(alternative,'signal','moments','match'),
             frameProgram(models,'signal','moments','energy'));
console.log('Verified stable dependency ordering and model-independent Rust binding');

// Logical rights come from live result edges. The same advance_state kernel
// has different rights under the two observations, even on a cache hit.
const emitDecoder=(p,r)=>emitGraph(p,r,relations,scope);
const rights=(entry,op)=>qwen.get(entry).accesses.find(a=>a.op===op).reads;
const state=rights('state_only','advance_state');
const output=rights('stage_output','advance_state');
for (const role of ['attn_k','attn_v','ssm_conv1d']) assert.ok(state.includes(role));
for (const role of ['attn_q','attn_output','indexer_q_proj','ssm_norm','ssm_out']) {
  assert.ok(!state.includes(role));
  assert.ok(output.includes(role));
}
assert.doesNotMatch(qwen.get('state_only').source,/Port::(?:hc_ffn|ffn_|attn_q[,\]]|output)/);
assert.doesNotMatch(qwen.get('stage_output').source,/_exps\b/);
assert.ok(rights('expert_output','paired_projection').includes('ffn_down_exps'));
assert.deepEqual(rights('expert_output','down_projection'),[]);
const roles=relations.ports;
const rust=emitDecoder(qwen,roles);
assert.match(rust,/WorkingSet::new/);
assert.equal(emitDecoder(decoderPrograms(permuted),roles),rust);
const incomplete=decoderABI(relations,scope);
delete incomplete.operations.advance_state.grants[1];
assert.throws(()=>lower(models.stage,incomplete),/missing operand contract/);
assert.throws(()=>emitDecoder(qwen,roles.slice(1)),/working set differs/);
assert.throws(()=>emitDecoder(qwen,[...roles,'extra']),/working set differs/);
console.log('Verified call-local working sets, output-dependent rights and complete port coverage');

const extent=footprint(qwen,'stage_output');
assert.deepEqual(footprint(qwen,'state_only'),[...new Set(
  qwen.get('state_only').accesses.flatMap(c=>c.reads))].sort());
assert.ok(!footprint(qwen,'state_only').some(p=>p.startsWith('ffn_')));
assert.ok(footprint(qwen,'expert_output').every(p=>extent.includes(p)));
assert.equal(new Set(extent).size,extent.length);
console.log('Verified nested expert coverage without duplicated role charges');

// The same data geometry can describe a constant, a gather or a sparse
// consumer. Co-resident pages are sealed exactly once, in physical order.
const sharedRuns=(p,b,n)=>runs(p,b,n,relations,scope,pathPlan);
const cover=[
  ['ssm_conv1d',33,16,1,0],['token_embd',64,16,1,0],
  ['attn_q_norm',16,16,1,0],['ssm_dt_bias',31,2,1,0],
  ['indexer_q_norm',80,16,1,0],['indexer_k_norm',96,16,1,0],
  ['ffn_gate_exps',112,32,2,48],['output',160,16,1,0],
];
assert.deepEqual(sharedRuns(qwen,cover,16),[[1,4],[10,11]]);
assert.throws(()=>sharedRuns(qwen,[['unknown',0,1,1,0]],16),/outside decoder/);
assert.throws(()=>sharedRuns(qwen,[['output',0,1,2,0]],16),/invalid binding/);
assert.throws(()=>sharedRuns(qwen,cover,0),/invalid page/);

// The arithmetic model is separately admitted and then linked to this
// board. Replaying unrelated (even valid) Wasm must fail.
import {arithmetic, reductions} from '../system/numerics.mjs';
import {runtimeCompiler} from '../system/contract.mjs';
const numeric=JSON.parse(fs.readFileSync('system/arithmetic.json'));
const linked=linkArithmetic(contract,numeric);
const law=(await runtimeCompiler(harness)).admit(numeric);
assert.equal(linked.source,arithmetic(contract,law));
assert.throws(()=>linkArithmetic(contract,evidence),/unreleased arithmetic/);
assert.throws(()=>linkArithmetic(contract,{admission:numeric.admission,surface:evidence.surface}));
const staleLaw=structuredClone(numeric);
staleLaw.admission.prismModel.facets.desiredState.execution.functions.mass.result[0]='sub32';
assert.throws(()=>linkArithmetic(contract,staleLaw),/unbound Prism/);
// The typed compiler derives the actual body. A valid different equation
// changes the program even though its argument types stay unchanged.
const alternate=structuredClone(law);
alternate.execution.functions.mass.result[0]='sub32';
assert.notEqual(arithmetic(contract,alternate),linked.source);
assert.equal(law.execution.constants.minimum,domain.minimum);
for(const edit of [
  g=>g.execution.provider=null,
  g=>g.execution.wide.sum=[],
  g=>g.execution.wideResults=[],
  g=>g.execution.constants.minimum=Number.NaN,
  g=>g.execution.functions.frequency.result=['round',['div32','base','width']],
  g=>g.execution.reduction=null,
  g=>g.cells[0].reverse(),
  g=>g.execution.semantics.contraction='fused',
  g=>delete g.execution.functions.gate,
  g=>g.execution.functions.route.ports.reverse(),
  g=>g.execution.functions.mass.result=['add64','total','prior'],
  g=>g.execution.functions.mass.result=['add32','total','prior'],
  g=>g.execution.functions.mass.result=['add32','total',['eval','weight','prior']],
  g=>g.execution.functions.mass.result=['mul32','weight','total','prior'],
  g=>g.execution.functions.mass.result=['mul32','total','foreign'],
]) {
  const copy=structuredClone(law);
  edit(copy);
  assert.throws(()=>arithmetic(contract,copy));
}
assert.throws(()=>reductions({}));
console.log('Verified arithmetic binding, ordered ports, precision, completeness and effect scope',linked.id);

import {relationships} from '../system/relations.mjs';
import {realize,providerIdentity,writePrograms} from '../system/realize.mjs';
import {maps,routing} from '../system/numerics.mjs';
const compiled=linkDecoder(contract,linked,receipt);
assert.equal(compiled.files.workloads,rust);
const definition=(await runtimeCompiler(harness)).admit(receipt);
const root=providerIdentity(kappa);
import {bindBoard,boardFiles} from '../system/board.mjs';
import {machine} from '../system/machine.mjs';
const boardCompiler=await runtimeCompiler(harness);

import {checkScalars} from './scalars.mjs';
checkScalars(definition.execution.scalars,linked.execution,kappa);
import {checkStreams} from './streams.mjs';
checkStreams(definition.execution,linked.execution,kappa,compiled.files);
import {checkResidues} from './residues.mjs';
checkResidues(definition.execution.residues,compiled,kappa);
import {checkEvolution} from './evolution.mjs';
checkEvolution(definition.execution,linked.execution,kappa,compiled.files);
const policy=definition.execution.runtime;
const generate=(runtime,hardware=physical)=>machine(runtime,relations,compiled.programs,domain,hardware,
  definition.execution.equivalence.substitutions.fold.domain,definition.execution.ordered,scope.traversal,
  definition.execution.equivalence.substitutions.successors.domain,definition.execution.equivalence.substitutions.walk.domain);
assert.equal(compiled.files.platform,boardFiles(physical).platform);
assert.equal(generate(policy).machine,compiled.files.machine);
assert.throws(()=>bindBoard(boardCompiler,definition));
for(const edit of [
  p=>p.platform=null,
  p=>p.changes.Attention.row[0]='f32',
  p=>p.changes.Delta.keys[1]='undeclared',
  p=>p.successors.indexed.poolKeys=[],
  p=>p.successors.recurrent.delta.reverse(),
  p=>delete p.successors.condition.shift,
  p=>p.sequence.path.reverse(),
  p=>p.sequence.terminal.advance='stage_output',
  p=>p.sequence.traversal.reverse(),
  p=>p.storage.reserve.push('workspace'),
  p=>p.storage.summary.pop(),
  p=>p.storage.retain[0]='ge',
  p=>p.storage.allocation='unknown',
  p=>delete p.lexical.delivery,
  p=>p.lexical.delivery.quotient=kappa(Buffer.from('different')),
  p=>delete p.lexical.delivery.domain.reduce,
  p=>p.lexical.delivery.domain.scalar.nodes.decode.body.nodes.prefix.value.reverse(),
  p=>p.lexical.partition=null,
  p=>p.lexical.order.reverse(),
  p=>p.lexical.resolution.reverse(),
  p=>p.lexical.rules.pop(),
  p=>p.lexical.tables.joined=p.lexical.tables.priority,
  p=>p.mixture.nodes.pop(),
  p=>p.mixture.nodes.find(n=>n[1]==='combine_experts')[3]='shared_gate',
  p=>p.mixture.nodes.find(n=>n[1]==='selected_products')[3]='activation',
  p=>p.mixture.nodes.push([['orphan'],'shared_products','activation']),
]){
  const candidate=structuredClone(policy);
  edit(candidate);
  assert.throws(()=>generate(candidate));
}
for(const edit of [
  p=>p.extents.record.pop(),
  p=>p.memory.bank=p.memory.ram,
  p=>p.memory.alignment=0,
  p=>p.memory.sections.reverse(),
  p=>p.memory.sections[0][2].reverse(),
  p=>p.memory.sections.pop(),
  p=>p.memory.sections[0][2].push('other'),
  p=>p.memory.domain.reverse(),
  p=>p.irq.doorbell=p.irq.special,
  p=>p.transport.states.reverse(),
  p=>p.transport.registers.ack=p.transport.registers.interrupt,
  p=>p.transport.roles.reverse(),
  p=>p.transport.transfer[1][1]='send',
  p=>p.transport.features.readOnly=p.transport.features.sizeMax,
  p=>p.transport.registers.descriptor=p.transport.registers.used+4,
]){
  const candidate=structuredClone(physical);
  edit(candidate.execution);
  assert.throws(()=>generate(policy,candidate));
}
const permutation=structuredClone(policy);
permutation.mixture.nodes.reverse();
assert.equal(generate(permutation).mixture,compiled.files.mixture);
assert.equal(compiled.files.mixture.match(/\.project_routes\(/g).length,1);
const staleHost=JSON.parse(fs.readFileSync('system/board.json'));
staleHost.admission.prismModel.facets.desiredState.execution.memory.firmwarePrefix++;
assert.throws(()=>boardCompiler.admit(staleHost),/unbound Prism/);
console.log('Verified platform binding, state effects, admission, scanning and device transactions');
assert.throws(()=>realize(contract,linked,definition,domain,null,physical),/unauthorized implementation/);
for(const edit of [
  x=>x.relations.layout.variants.indexed.reverse(),
  x=>x.relations.reads.updated.push('attn_q'),
  x=>x.relations.rank=null,
  x=>x.relations.ports.pop(),
  x=>x.relations.definitions.input.operations++,
  x=>x.arithmetic=null,
  x=>x.provider=null,
]) {
  const changed=structuredClone(definition);
  edit(changed.execution);
  assert.throws(()=>realize(contract,linked,changed,domain,root,physical));
}
for(const edit of [
  p=>p.indexed.plan.find(n=>n.select).select.indices=p.indexed.plan[0].key,
  p=>p.recurrent.ports[0].uses[0].key='unknown',
  p=>p.attention.plan.at(-1).deps.push(p.attention.plan.length),
  p=>p.condition.ports[0].uses=[],
]) {
  const plans=JSON.parse(JSON.stringify(domain.plans));
  edit(plans);
  assert.throws(()=>relationships(plans,domain.rank,()=>null));
}
assert.throws(()=>routing(definition.execution.routing.slice(1)));
assert.throws(()=>routing(definition.execution.routing.slice(0,-1)));
const rows=definition.execution.maps;
import {ordered as orderedMaps} from '../system/ordered.mjs';
const order=definition.execution.ordered;
const compileOrder=(s,m=rows,a=linked.execution)=>orderedMaps(s,m,a);
const sequence=compileOrder(order);
for(const k of ['maps','release'])assert.equal(sequence[k],compiled.files[k]);
const renamedOrder=structuredClone(order);
renamedOrder.address=['i','j'];
renamedOrder.axis='j';
renamedOrder.partition=['i'];
renamedOrder.available.splice(1,2,'predecessor','producer');
const renamedMaps=structuredClone(rows);
renamedMaps.fold=renamedMaps[renamedOrder.transition];
delete renamedMaps[renamedOrder.transition];
renamedOrder.transition='fold';
assert.deepEqual(compileOrder(renamedOrder,renamedMaps),sequence);
for(const edit of [
  s=>s.seed='one',
  s=>s.address.reverse(),
  s=>s.axis=s.partition[0],
  s=>s.delivery='descending',
  s=>s.available[0]='min',
  s=>s.available[2]=s.available[1],
  s=>s.trailing=['gain',1],
  s=>s.transition='missing',
  s=>s.ownership='borrow',
  s=>s.settlement='first'
]) {
  const altered=structuredClone(order);
  edit(altered);
  assert.throws(()=>compileOrder(altered));
}
for(const edit of [
  x=>x.maps.mixture[1].reverse(),
  x=>x.maps.mixture[0][0]='half',
  x=>x.maps.begin_ordered=x.maps.mixture,
  x=>x.abi.functions.gain.result=['abs','logit'],
  x=>x.abi.functions.accumulate.result[0]='add64',
]) {
  const altered=structuredClone({maps:rows,abi:linked.execution});
  edit(altered);
  assert.throws(()=>compileOrder(order,altered.maps,altered.abi));
}
for(const name of ['recurrent','attention','indexed']) {
  const altered=JSON.parse(JSON.stringify(domain.plans));
  const stage=altered[name].plan;
  const index=stage.findIndex(n=>JSON.parse(n.meaning).primitive==='renormalize');
  const weighted=stage.findIndex(n=>n.deps.includes(index));
  stage.find(n=>n.deps.includes(weighted)).deps.reverse();
  assert.throws(()=>relationships(altered,domain.rank,()=>null),/reordered mixture/);
}
console.log('Verified rank release, reduction fusion, linear ownership and ordered trailing terms');
for(const invalid of [
  [['row'],['gate',0,2]],
  [['row'],['gate',0,0]],
  [['row'],['sum',0,1]],
  [['row'],['pool',0]],
  [['word'],['pool',0,1]],
  [['row'],['unknown',0,1]],
])assert.throws(()=>maps({example:invalid},linked.execution));
const reversed=structuredClone(rows);
reversed.branch[1]=['pool',['pool',0,1],2];
assert.notEqual(compileOrder(order,reversed).maps,compiled.files.maps);
console.log('Verified ordered row programs, views, arity and scalar precision');
console.log('Verified decoder plans, storage order, rights, rank and provider',compiled.id);

// Verify the executable law independently of Console facet admission.
import {indexed} from '../system/indexed.mjs';
import {folds} from '../system/realize.mjs';
const equations=definition.execution.indexed;
assert.equal(folds(equations,kappa),compiled.files.indexed);
const signed=def=>indexed(def,['i8','i128'],kappa);
const dot=signal.execution.indexed.dot;
const renamed=JSON.parse(JSON.stringify(dot,(key,value)=>
  typeof value==='string' && ['i','s','x','y'].includes(value)?'alias_'+value:value));
assert.deepEqual(signed(dot),signed(renamed));
assert.equal(signed(dot).source.includes('alias_'),false);
const orderedDifference=signal.execution.indexed.subtract;
const flippedArguments=structuredClone(orderedDifference);
flippedArguments.result=['sub','b','a'];
assert.notEqual(signed(orderedDifference).identity,signed(flippedArguments).identity);
for(const [label,edit,expected] of [
  ['unknown primitive',d=>d.result[0]='opaque',/arity|unknown numerical/],
  ['unknown dependency',d=>d.result[1]='bad',/unbound dependency/],
  ['precision change',d=>d.state[0][3][2]=['zero','f32'],/incompatible precision/],
  ['uninitialized read',d=>d.result[1]='out',/invalid ownership/],
  ['ungranted effect',d=>d.ports[0][2]='dma',/unsupported effect/],
  ['missing dimension',d=>d.axes.pop(),/unbound axis/],
  ['hidden carry',d=>d.state.push(['unused','f32',['zero','f32'],'unused']),/unobserved recurrence/],
  ['mutable alias',d=>d.ports[0][2]='update',/multiple mutable owners/],
  ['missing write',d=>d.write=[],/non-injective output/],
  ['invalid widening',d=>d.result=['as_i128','x'],/invalid precision/]
]) {
  const variant=structuredClone(equations);
  edit(variant.normalize);
  assert.throws(()=>folds(variant,kappa),expected,label);
}
const missing=structuredClone(equations);
delete missing.normalize;
assert.throws(()=>folds(missing,kappa),/incomplete indexed ABI/);
for(const name of fs.readdirSync('examples').filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5))) {
  const admitted=runtime.admit(JSON.parse(fs.readFileSync('examples/'+name+'.json')));
  assert.equal(admitted.modelKappa,fs.readFileSync('examples/'+name+'.kappa','utf8').trim());
  const x=admitted.execution, abi=frameABI(x,kappa,physical.execution.frames);

  for(const [key,model] of Object.entries(x.workloads))
    for(const observation of Object.keys(model.observations))
      assert.ok(makeFrame(x.workloads,x.capability,key,observation,{[x.capability]:abi}));
}
console.log('Verified indexed fold identities, domains, effects and executable closure');

import {protocol} from '../system/protocol.mjs';
import {challengeController} from './test_finite.mjs';
assert.equal(protocol(physical),compiled.files.protocol);
challengeController(physical,sdk,compiled.files.protocol);
for(const edit of [
  p=>p.begin_work=['unbind'],
  p=>p.open=['ungranted'],
  p=>p.shutdown=[],
  p=>p.outcomes.pop(),
  p=>p.outcomes.push(['Running',true,['confirm','finish','idle']]),
  p=>p.outcomes[0][2]=['finish'],
  p=>p.outcomes[1][2]=p.outcomes[0][2],
  p=>p.outcomes[2][2]=['confirm','idle']
]) {
  const invalid=structuredClone(physical);
  edit(invalid.execution.protocol);
  assert.throws(()=>protocol(invalid));
}
console.log('Verified protocol paths, refusal edges and terminal ownership');

import {codec,stateIdentity} from '../system/continuity.mjs';
const wire=definition.execution.continuation;
for(const edit of [
  w=>delete w.records.sequence,
  w=>w.records.layer[1]=w.records.layer[0],
  w=>w.records.authority[0][1]='word',
  w=>w.types.vector=['sequence','float'],
  w=>w.types.rows=['sequence','finite32'],
  w=>w.wordBits/=2,
  w=>w.endian='big'
]) {
  const bad=structuredClone(wire);
  edit(bad);
  assert.throws(()=>codec(bad));
}
const digest=label=>kappa(Buffer.from(label));
const bindings={model:contract.modelKappa,weights:digest('weights'),program:definition.execution,
  authority:{grants:['read']},artifacts:{kernel:digest('kernel')}};
const identify=b=>stateIdentity(b,kappa,canonicalJson);
const origin=identify(bindings);
for(const [compatible,edit] of [
  [true,b=>b.program.implementation=digest('other producer')],
  [true,b=>b.program.runtime.platform=digest('other platform')],
  [false,b=>b.model=digest('other model')],
  [false,b=>b.weights=digest('other weights')],
  [false,b=>b.program.continuation.records.layer.reverse()],
  [false,b=>b.program.runtime.changes.Attention.row.reverse()],
  [false,b=>b.authority.grants.push('write')],
  [false,b=>b.artifacts.kernel=digest('other law')]
]) {
  const altered=structuredClone(bindings);
  edit(altered);
  assert.equal(identify(altered)===origin,compatible);
}
console.log('Checked record domains, causal dependencies, authority and producer independence');

import {checkGeometry} from './geometry.mjs';
checkGeometry(receipt.admission.prismModel.facets.desiredState,physical.execution);

import {checkFields} from './fields.mjs';
checkFields(definition.execution.representations,projection,compiled);
import {checkIntegers} from "./integer.mjs";
checkIntegers(definition.execution.integer,compiled,kappa,definition.execution.equivalence.substitutions.alphabet);
import {checkRows,checkReadiness} from './rows.mjs';
import {checkActivations} from './activations.mjs';
checkActivations(definition.execution,domain,compiled,kappa,projection);
checkRows(definition.execution.contractions,domain,compiled);
checkReadiness(definition.execution.readiness,domain,compiled);
import {checkExtents} from "./extent.mjs";
checkExtents(definition.execution);
if(process.argv.includes('--stage'))writePrograms('.local/system',compiled);
