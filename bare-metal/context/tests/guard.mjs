// Audit the actual continuation guard separately from the compiler's
// source projection. Rebuild the finite decision and exercise it in Rust.
import assert from 'node:assert/strict';
import {dispatchProgram} from '../system/dispatch.mjs';
import {verifyWords} from './alphabet.mjs';
import {execFileSync} from 'node:child_process';
import {readdirSync,existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {compiler,runtimeCompiler} from '../system/contract.mjs';
import {createHash} from 'node:crypto';
import {compilePartition,quotient} from './partition-machine.mjs';
import {recover,positive,dependencies} from './ingress-flow.mjs';
import {challenge} from './partition-proof.mjs';
import {validateLanguage} from './language.mjs';
import {codec} from '../system/continuity.mjs';
import {representations} from '../system/fields.mjs';
import {equivalence,closure,lift} from '../system/equivalence.mjs';
import {pathToFileURL} from 'node:url';

const folder=process.argv[2];
const harness=resolve(process.env.HARNESS||'../..');
const {canonicalJson}=await import(pathToFileURL(join(harness,'node_modules/prism-code/src/archive.mjs')));
const read=p=>JSON.parse(readFileSync(p));
const {admit,kappa,linkDecoder,linkArithmetic}=await compiler(harness);
const graph=read('system/decoder.json');
const {execution:program}=(await runtimeCompiler(harness)).admit(graph);
const {facets,operator}=graph.admission.prismModel;
const authority={...facets.authorization,operator,platform:read('system/board.json').admission.prismModel.facets.authorization};
const {projection,workloads}=admit(read('system/console.json')).execution;
const {units}=representations(program.representations,projection);
const receipt=read(join(folder,'continuation.json'));
const {witness,artifacts,modelKappa:model,root:weights}=receipt;
const state={authority,model,weights,artifacts,program};
const contract=admit(read('system/console.json'));
assert.equal(model,contract.modelKappa,'different activation model');
const arithmetic=linkArithmetic(contract,read('system/arithmetic.json'));
const linked=linkDecoder(contract,arithmetic,graph);
// Regenerate every mathematical projection without loading the staged
// sources. An internally consistent continuation is insufficient evidence
// of which implementation the current model actually projects.
const pins=read('checks/generated.json');
const provider=join(harness,'prism/products/provider.rs');
const lifecycle=readFileSync('../inputs/products/lifecycle.rs');
for(const [name,data] of [['provider.rs',readFileSync(provider)],['lifecycle.rs',lifecycle]])
  assert.equal(createHash('sha256').update(data).digest('hex'),pins['products/'+name]);
const full=process.argv.includes('--linked');
const vocabulary=read(join(folder,'vocabulary.json'));
const raw=compilePartition(program.runtime.lexical,linked.language.contractions,
  read(join(harness,'decoder/prism/byte-domain.json')));
const proofOfPartition=quotient(raw);
const refused=challenge(raw,proofOfPartition);
const {identity}=await import(pathToFileURL(join(harness,'src/prism/intent.mjs')));
assert.equal(identity(proofOfPartition.machine),vocabulary.machine);
assert.ok(Number.isSafeInteger(vocabulary.segments)&&vocabulary.segments>0&&vocabulary.segments<=vocabulary.bytes);
console.log('Verified streaming projection and refused',refused,'changed decisions');
{
const source=String(linked.files.partition);
const {domain}=program.runtime.lexical.delivery;
function verifyDelivery(text,law){
  const machine=recover(text);
  assert.deepEqual(machine,proofOfPartition.machine);
  positive(machine);
  const seen=new Set(['domain']);
  dependencies(law,text,(id,_,requires)=>{
    assert(!seen.has(id)&&requires.every(parent=>seen.has(parent)));
    seen.add(id);
    return id;
  },'domain');
}
verifyDelivery(source,domain);
const changes=[
  text=>text.replace(/(&\[\(\d+,\d+\),)/,'&['),
  text=>text.replace(/Some\(\d+\)/,'None'),
  text=>text.replace('(false,true,','(true,false,'),
  text=>text.replace('scalar(input)?','other(input)?'),
  text=>text.replace('stage(&mut workspace','reduce(&mut workspace')
];
for(const change of changes){
  const altered=change(source);
  assert(altered!==source);
  assert.throws(()=>verifyDelivery(altered,domain));
}
const revisions=[
  d=>delete d.consume.nodes.demand.recurrence.nodes.resolve,
  d=>d.reduce.nodes.emit.body.nodes.next.prior='advance',
  d=>d.scalar.nodes.decode.body.nodes.accept.prior=null,
  d=>d.stage.nodes.resolved.observe[0]='stage'
];
for(const edit of revisions){
  const altered=structuredClone(domain);
  edit(altered);
  assert.throws(()=>verifyDelivery(source,altered));
}
console.log('Refused',changes.length+revisions.length,'damaged delivery projections and nested dependencies');
}
const facts=['reference','binding','pieces','corpus','expected','count','inputs','words','bytes'];
const {machine:machineId,segments,...referenceFacts}=vocabulary;
assert.deepEqual(referenceFacts,Object.fromEntries(facts.map(key=>[key,linked.language.lex[key]])),
  'lexical reference does not match admitted evidence');
const language=validateLanguage(folder,linked,artifacts['.local/system/language.rs'],kappa,
  {full,record:process.argv.includes('--record-language')});
const emitted={...linked.files,language,
  arithmetic:arithmetic.source,lifecycle,
  provider:execFileSync('patch',['--batch','--forward','--fuzz=0','-s','-o','-',
    '-i','system/numerical-host.patch',provider])};
const projected=Object.fromEntries(Object.entries(emitted).map(([name,body])=>
  ['.local/system/'+name+'.rs',kappa(Buffer.from(body))]));
const observed=Object.fromEntries(Object.entries(artifacts).filter(([path])=>path.startsWith('.local/system/')));
assert.deepEqual(observed,projected,'different generated module inventory or realization');
console.log('Reconciled',Object.keys(projected).length,'continuation inputs with admitted projections and SDK');
assert.equal(artifacts.dispatch,kappa(Buffer.from(contract.dispatch)));
const sources={plans:linked.plans,body:linked.files.machine,producer:readFileSync('src/decode.rs','utf8')};
// A suffix of an authentic lineage is internally consistent. Establish
// the required prefix independently, from the actual control image.
const trial=read(join(folder,'result.json'));
assert.equal(trial.platform,program.runtime.platform);
const controls=readdirSync('checks').map(name=>join('checks',name)).filter(path=>{
  const file=join(path,'result.json');
  return existsSync(file)&&read(file).candidate?.firmware===trial.previous.firmware;
});
assert.equal(controls.length,1,'missing or ambiguous control image');
const control=read(join(controls[0],'result.json'));
const prior=read(join(controls[0],'continuation.json')).witness.platform;
const required=[...prior.predecessors];
if(trial.platform!==control.platform){
  const readers=Object.fromEntries(Object.entries(prior.bindings).map(([name,pair])=>[name,pair[1]]));
  required.unshift({identity:control.platform,stamp:prior.linked,readers});
}
const proof=x=>{
  const result=closure(x,units,kappa,canonicalJson,workloads,sources);
  assert.deepEqual(result.witness.platform.predecessors,required,'unaccounted platform transition');
  return result;
};
const {guard,witness:computed}=proof(state);
assert.deepEqual(computed,witness);
assert.equal(receipt.continuation,witness.normal);
if(process.argv.includes('--linked')){
  assert.deepEqual(read('.local/system/continuation.json'),receipt);
  for(const [path,digest] of Object.entries(artifacts))if(path.includes('/'))
    assert.equal(kappa(readFileSync(path)),digest,'linked input '+path);
  // Reconstruct historical processor bodies from the linked code and
  // the reader implementation actually present at that transition.
  const target=readFileSync('.local/system/platform.rs','utf8');
  const label=address=>'pub const ADDRESS:&str="'+address+'";';
  const [processor,bank,...extra]=target.split('pub struct Bank {');
  assert.ok(bank&&extra.length===0);
  const platform=read('system/board.json').admission.prismModel;
  assert.equal(program.runtime.platform,platform.modelKappa);
  const prefix=dispatchProgram(platform.facets.desiredState.execution);
  assert.ok(processor.startsWith(prefix));
  const fields=processor.slice(prefix.length).split(label(program.runtime.platform));
  assert.equal(fields.length,2);
  for(const {identity,stamp,readers} of witness.platform.predecessors){
    const predecessor=program.equivalence.substitutions.platform.evidence[witness.platform.predecessors.findIndex(p=>p.identity===identity)];
    const folder=readdirSync('checks').find(name=>existsSync('checks/'+name+'/continuation.json')&&kappa(readFileSync('checks/'+name+'/continuation.json'))===predecessor);
    const parent=read('checks/'+folder+'/board.json').admission.prismModel;
    assert.equal(parent.modelKappa,identity);
    const sealed=Object.hasOwn(parent.facets.desiredState.execution,'bankProjection');
    const prior=parent.facets.desiredState.execution;
    const old=(prior.dispatch?dispatchProgram(prior):'')+fields.join(label(identity))+(sealed?'pub struct Bank {'+bank:'');
    assert.equal(kappa(Buffer.from(old)),stamp);
    assert.notEqual(kappa(Buffer.from(old+' ')),stamp);
  }
  assert.equal(kappa(Buffer.from(target)),witness.platform.linked);
  const activation=readFileSync('.local/system/activation.rs','utf8');
  const dispatch=readFileSync('.local/system/dispatch.rs','utf8');
  // Verify the complete dispatch body and the two typed release bindings.
  assert.ok(dispatch.startsWith(contract.dispatch));
  const bindings=dispatch.slice(contract.dispatch.length).trimEnd().split('\n').map(row=>{
    const [,name,value]=row.match(/^pub const (\w+):&str="(blake3:[a-f0-9]+)";$/);
    return [name,value];
  });
  assert.deepEqual(bindings,[['DECODER',linked.id],['ARITHMETIC',arithmetic.id]]);
  // The SDK wire appends LE u32 (available,workers) to the three identities.
  // SERIAL_ID is specifically the identity at unit width.
  const lane=Buffer.alloc(Uint32Array.BYTES_PER_ELEMENT);
  lane.writeUInt32LE(1);
  const identities=[model,weights,receipt.surfaceId].map(value=>Buffer.from(value.split(':')[1],'hex'));
  const serial=kappa(Buffer.concat([...identities,lane,lane]));
  function verifyActivation(text){
    assert.ok(text.endsWith(guard));
    const fields=text.slice(0,-guard.length).trimEnd().split('\n').map(row=>{
      const [,name,width,list]=row.match(/^const (\w+): \[u8;(\d+)\]=\[([0-9,]+)\];$/);
      const bytes=Buffer.from(list.split(',').map(Number));
      assert.equal(bytes.length,Number(width));
      assert.equal([...bytes].join(','),list);
      return [name,'blake3:'+bytes.toString('hex')];
    });
    assert.deepEqual(fields,[['MODEL_ID',model],['WEIGHT_ID',weights],['SURFACE_ID',receipt.surfaceId],
      ['SERIAL_ID',serial],['CONTINUATION_ID',witness.normal]]);
  }
  verifyActivation(activation);
  for(const row of activation.split('\n')){
    if(row.startsWith('const '))assert.throws(()=>verifyActivation(activation.replace(row,'')));
  }
  assert.throws(()=>verifyActivation('fn foreign(){}\n'+activation));
}
const altered=kappa(Buffer.from('substitution'));
const refusal=[
  b=>b.artifacts['src/session.rs']=altered,
  b=>b.program.equivalence.substitutions.persistence.domain.order.reverse(),
  b=>b.program.equivalence.substitutions.persistence.domain.regions.state.pop(),
  b=>b.program.equivalence.substitutions.persistence.domain.ownership='move',
  b=>b.program.equivalence.substitutions.persistence.evidence=altered,
  b=>b.program.equivalence.substitutions.persistence.bindings['src/session.rs'].reverse(),
  b=>delete b.program.equivalence,
  b=>delete b.program.equivalence.substitutions.ancestry,
  b=>b.program.equivalence.substitutions.ancestry.evidence=altered,
  b=>b.program.equivalence.substitutions.ancestry.resolution=altered,
  b=>delete b.program.equivalence.substitutions.ancestry.domain.graphs.terminal,
  b=>b.program.equivalence.substitutions.ancestry.domain.graphs.prune.nodes.release.until=['yes'],
  b=>b.program.equivalence.substitutions.ancestry.domain.graphs.resolve.nodes.split.bind.reverse(),
  b=>b.artifacts['.local/system/ancestry.rs']=altered,
  b=>b.artifacts['src/paths.rs']=altered,
  b=>delete b.program.equivalence.substitutions.residency,
  b=>b.program.equivalence.substitutions.residency.evidence=altered,
  b=>b.program.equivalence.substitutions.residency.resolution=altered,
  b=>b.program.equivalence.substitutions.residency.domain.graphs.retain.nodes.marginal.variants.pop(),
  b=>b.program.equivalence.substitutions.residency.domain.graphs.settle.nodes.repay.bind.reverse(),
  b=>b.program.equivalence.substitutions.residency.domain.order.numerator.reverse(),
  b=>b.program.equivalence.substitutions.residency.domain.graphs.settle.nodes.bound.value[2]='capacity',
  b=>b.program.equivalence.substitutions.residency.domain.graphs.settle.nodes.frontier.yes.nodes.trim.value[2]=['zero'],
  b=>b.program.equivalence.substitutions.residency.domain.graphs.compare.nodes.x_1_1.value[3]=['nothing'],
  b=>b.program.equivalence.substitutions.residency.domain.graphs.get.nodes.observe.value.pop(),
  b=>b.artifacts['.local/system/residency.rs']=altered,
  b=>b.artifacts['src/reuse.rs']=altered,
  b=>delete b.program.equivalence.substitutions.products,
  b=>b.program.equivalence.substitutions.products.evidence=altered,
  b=>b.program.equivalence.substitutions.products.resolution=altered,
  b=>b.program.equivalence.substitutions.products.domain.graphs.resolve.nodes.probe.yes.nodes.accounting.variants.pop(),
  b=>b.program.equivalence.substitutions.products.domain.graphs.resolve.nodes.difference.no.nodes.tail.value.pop(),
  b=>b.program.equivalence.substitutions.products.domain.graphs.drop.nodes.release.value.pop(),
  b=>b.artifacts['.local/system/resolution.rs']=altered,
  b=>b.artifacts['src/products.rs']=altered,
  // The successor inventory now requires an evolution carrier. A missing
  // carrier cannot even form a grant. A changed numerical law below
  // must still form a distinct continuation identity.
  b=>b.program.evolution={},
  b=>delete b.program.evolution.retain.row,
  b=>delete b.program.equivalence.substitutions.observation,
  b=>b.program.equivalence.substitutions.observation.domain.sites.pop(),
  b=>b.program.equivalence.substitutions.observation.ports.reverse(),
  b=>b.artifacts[witness.execution.adapter]=witness.execution.prior,
  b=>b.artifacts[witness.execution.unit]=altered,
  b=>b.program.equivalence.substitutions.execution.domain.plan.partition.pop(),
  b=>b.program.equivalence.substitutions.algebra.scope.addresses.reverse(),
  b=>b.program.equivalence.substitutions.algebra.scope.prerequisites.physical.shift(),
  b=>b.artifacts['.local/system/economy.rs']=altered,
  b=>b.program.equivalence.substitutions.algebra.price.manifest.steps.reverse(),
  b=>b.program.equivalence.substitutions.algebra.contract.graph.cut.values++,
  b=>b.program.equivalence.substitutions.algebra.contract.graph.region.operands.reverse(),
  b=>b.program.equivalence.substitutions.algebra.contract.proof.stages.pop(),
  b=>b.artifacts['.local/system/algebra.rs']=altered,
  b=>b.program.equivalence.substitutions.cohort.price.manifest.steps.reverse(),
  b=>b.program.equivalence.substitutions.cohort.coefficient=altered,
  b=>b.program.equivalence.substitutions.cohort.bindings['src/products.rs'].reverse(),
  b=>b.artifacts['.local/system/support.rs']=altered,
  b=>b.artifacts['.local/system/cohort.rs']=altered,
  b=>b.program.equivalence.substitutions.execution.domain.graph.steps.reverse(),
  b=>b.program.equivalence.substitutions.execution.domain.kernel=altered,
  b=>b.program.equivalence.substitutions.execution.domain.graph.release.reverse(),
  b=>b.program.equivalence.substitutions.execution.domain.plan.carriers[0].ordered=[],
  b=>b.artifacts[witness.lease.adapter]=witness.lease.prior,
  b=>b.artifacts[witness.lease.unit]=altered,
  b=>b.program.equivalence.substitutions.holds.domain.kernel=altered,
  b=>b.program.equivalence.substitutions.holds.domain.relations.pop(),
  b=>b.program.equivalence.substitutions.holds.domain.cover.reverse(),
  b=>b.program.equivalence.substitutions.holds.domain.drain='withdraw',
  b=>b.program.equivalence.substitutions.holds.prior=altered,
  b=>b.artifacts[witness.columns.adapter]=witness.columns.prior,
  b=>b.artifacts[witness.columns.unit]=altered,
  b=>b.program.equivalence.substitutions.coordinates.domain.carriers.shift(),
  b=>b.program.equivalence.substitutions.coordinates.domain.bindings.reverse(),
  b=>b.program.equivalence.substitutions.coordinates.domain.access.pop(),
  b=>b.program.equivalence.substitutions.coordinates.domain.access.reverse(),
  b=>b.program.equivalence.substitutions.coordinates.prior=altered,
  b=>b.program.equivalence.substitutions.coordinates.domain.absence='top',
  b=>b.artifacts['src/mapping.rs']=witness.directory.prior,
  b=>b.program.equivalence.substitutions.ownership.current=witness.directory.prior,
  b=>b.program.equivalence.substitutions.observation.domain.publication.pop(),
  b=>b.program.equivalence.substitutions.observation.evidence=altered,
  b=>b.program.equivalence.substitutions.observation.bindings['src/projection.rs'].reverse(),
  b=>b.artifacts['src/projection.rs']=altered,
  b=>delete b.program.equivalence.substitutions.grants,
  b=>b.program.equivalence.substitutions.grants.domain.initial.pop(),
  b=>b.program.equivalence.substitutions.grants.domain.writes.pop(),
  b=>b.program.equivalence.substitutions.grants.domain.writes[0].capacity='inner',
  b=>b.program.equivalence.substitutions.grants.domain.cuts.predict[0].fixed.pop(),
  b=>b.program.equivalence.substitutions.grants.domain.cuts.advance[0].rate.push('observe'),
  b=>b.program.equivalence.substitutions.grants.domain.delivery.release='acquire',
  b=>b.program.equivalence.substitutions.grants.evidence=altered,
  b=>b.program.equivalence.substitutions.grants.bindings['src/context.rs'].reverse(),
  b=>b.artifacts['.local/system/grants.rs']=altered,
  b=>delete b.program.equivalence.substitutions.frontier,
  b=>delete b.program.equivalence.substitutions.frontier.domain.graphs.predict,
  b=>b.program.equivalence.substitutions.frontier.domain.graphs.predict.nodes.resolution.demand.captures.pop(),
  b=>b.program.equivalence.substitutions.frontier.domain.graphs.predict.nodes.resolution.demand.graph.nodes.provenance.wire.order='big',
  b=>b.program.equivalence.substitutions.frontier.domain.readout.rank.nodes.reduce.value.pop(),
  b=>b.artifacts['.local/system/winner.rs']=altered,
  b=>b.artifacts['src/selection.rs']=altered,
  b=>b.program.equivalence.substitutions.frontier.resolution=altered,
  b=>b.program.equivalence.substitutions.frontier.evidence=altered,
  b=>b.program.equivalence.substitutions.frontier.domain.graphs.advance.nodes.operands.value.reverse(),
  b=>b.artifacts['.local/system/frontier.rs']=altered,
  b=>delete b.program.equivalence.substitutions.frontier.domain.graphs.complete,
  b=>delete b.program.equivalence.substitutions.frontier.domain.lifecycle.custody,
  b=>b.program.equivalence.substitutions.frontier.domain.graphs.complete.nodes.release.value.reverse(),
  b=>b.program.equivalence.substitutions.frontier.domain.graphs.complete.nodes.unresolved.yes.nodes.restore.yes.nodes.apply.value.pop(),
  b=>delete b.program.equivalence.substitutions.walk,
  b=>b.program.equivalence.substitutions.walk.evidence=altered,
  b=>b.program.equivalence.substitutions.walk.resolution=altered,
  b=>b.program.equivalence.substitutions.walk.domain.rows.reverse(),
  b=>b.program.equivalence.substitutions.walk.domain.graphs.restore_path.edges[2].body.edges.reverse(),
  b=>delete b.program.equivalence.substitutions.successors,
  b=>b.program.equivalence.substitutions.successors.resolution=altered,
  b=>b.program.equivalence.substitutions.successors.evidence=altered,
  b=>b.program.equivalence.substitutions.successors.domain.records.Delta.selector=false,
  b=>b.program.runtime.changes.Attention.row.reverse(),
  b=>b.artifacts['src/decode.rs']=altered,
  b=>b.artifacts['.local/system/machine.rs']=altered,
  b=>delete b.program.equivalence.substitutions.scope,
  b=>b.program.equivalence.substitutions.scope.evidence=altered,
  b=>delete b.program.equivalence.substitutions.scope.observations,
  b=>b.program.equivalence.substitutions.scope.observations.state_only=altered,
  b=>b.program.equivalence.substitutions.scope.resolution=altered,
  b=>b.program.equivalence.substitutions.scope.domain.operations.feed.results[0].invokes=[],
  b=>b.program.equivalence.substitutions.scope.domain.operations.advance_state.results.reverse(),
  b=>b.program.equivalence.substitutions.scope.domain.operations.advance_state.results[0].reads.push('terms'),
  b=>b.program.equivalence.substitutions.scope.domain.activation.pop(),
  b=>b.artifacts['.local/system/workloads.rs']=altered,
  ...required.map((_,i)=>b=>b.program.equivalence.substitutions.platform.evidence.splice(i,1)),
  b=>delete b.program.equivalence.substitutions.fold,
  b=>b.program.equivalence.substitutions.fold.evidence=altered,
  b=>b.program.equivalence.substitutions.fold.domain.reduction.domain.reverse(),
  b=>b.program.equivalence.substitutions.fold.domain.reduction.factor='forged',
  b=>b.program.equivalence.substitutions.fold.domain.borrow.push('gains'),
  b=>b.program.ordered.delivery='descending',
  ...['maps','mixture','release'].map(key=>b=>b.artifacts['.local/system/'+key+'.rs']=altered),
  b=>delete b.program.equivalence.substitutions.platform,
  b=>b.program.equivalence.substitutions.platform.evidence=altered,
  b=>b.program.equivalence.substitutions.platform.relation='trust',
  b=>b.program.equivalence.substitutions.platform.evidence.reverse(),
  b=>b.program.equivalence.substitutions.platform.evidence.pop(),
  b=>b.program.equivalence.substitutions.platform.preserve.pop(),
  b=>b.program.equivalence.substitutions.platform.bindings['src/session.rs']=[altered,altered],
  b=>b.program.equivalence.substitutions.platform.bindings['src/runtime.rs'][0]=altered,
  b=>b.artifacts['src/runtime.rs']=altered,
  b=>b.artifacts['src/team.rs']=altered,
  b=>b.artifacts['.local/system/platform.rs']=altered,
  b=>delete b.program.equivalence.substitutions.placement,
  b=>b.program.equivalence.substitutions.placement.preserve.reverse(),
  b=>b.program.equivalence.substitutions.placement.evidence=altered,
  b=>b.program.equivalence.substitutions.placement.inputs['src/arena.rs']=altered,
  b=>b.program.equivalence.substitutions.placement.linked['.local/system/costs.rs']=altered,
  b=>b.artifacts['src/arena.rs']=altered,
  b=>b.artifacts['.local/system/costs.rs']=altered,
  b=>b.program.runtime.storage.selection.domains.width.requests[1]='held',
  b=>delete b.program.equivalence.substitutions.alphabet,
  b=>b.program.equivalence.substitutions.alphabet.actions.reverse(),
  b=>b.program.equivalence.substitutions.alphabet.order='big',
  b=>b.program.equivalence.substitutions.alphabet.width='packet',
  b=>b.program.equivalence.substitutions.alphabet.preserve.pop(),
  b=>b.program.equivalence.substitutions.alphabet.alignment='word',
  b=>b.artifacts['.local/system/integer.rs']=witness.members.at(-1).dictionary,
  b=>b.program.equivalence.normal='any',
  b=>b.program.equivalence.observation.reverse(),
  b=>b.program.equivalence.substitutions.residues.preserve.pop(),
  b=>b.program.equivalence.substitutions.residues.axis='consumer',
  b=>b.program.equivalence.substitutions.unknown={},
  b=>b.program.equivalence.contract=altered,
  b=>b.program.residues.realization.gain='u16',
  b=>b.program.residues.expression.free.reverse(),
  b=>b.artifacts['.local/system/checkpoint.rs']=witness.wire,
  b=>b.artifacts['.local/system/residues.rs']=witness.members.at(-1).projection
];
for(const edit of refusal){
  const x=structuredClone(state);
  edit(x);
  assert.throws(()=>proof(x),String(edit));
}
// An attacker can recompute an internally consistent derivation for a
// different order. It must not authorize the existing code or its state.
import {walk} from '../system/walk.mjs';
{
  const changed=structuredClone(state);
  const {relations,runtime,equivalence}=changed.program;
  const rule=equivalence.substitutions.walk;
  const edges=rule.domain.graphs.restore_path.edges[2].body.edges;
  edges.splice(2,2,...edges.slice(2).reverse());
  const {trace,source}=walk(runtime.sequence,relations.definitions,linked.programs,
    linked.scope.traversal,rule.domain);
  rule.resolution=kappa(Buffer.from(JSON.stringify([trace,source])));
  assert.throws(()=>proof(changed),/unbound traversal projection/);
  const body=source+sources.body.slice(sources.body.indexOf('\nenum Change {'));
  changed.artifacts['.local/system/machine.rs']=kappa(Buffer.from(body));
  assert.throws(()=>closure(changed,units,kappa,canonicalJson,workloads,{...sources,body}),
    /unverified ordered effects/);
}
const invalidate=[
  b=>b.model=altered,b=>b.weights=altered,
  b=>b.authority.grants.push('unapproved'),b=>b.authority.platform.grants.pop(),
  b=>b.program.evolution.rounding='towardZero',
  b=>b.program.grammar={},
  b=>b.artifacts['.local/system/rows.rs']=altered,
  b=>b.artifacts.catalog=altered
];
for(const edit of invalidate){
  const x=structuredClone(state);
  edit(x);
  const changed=proof(x);
  for(const prior of witness.members)
    assert.ok(!changed.witness.members.some(m=>m.contract===prior.contract),String(edit));
}
const different=structuredClone(state);
different.program.implementation=altered;
assert.deepEqual(proof(different).witness,witness);
const programs=equivalence(program,units,kappa,workloads);
verifyWords(programs,witness,kappa,harness);
const {active,abstract}=programs;
let rejected=0;
for(const view of [active,abstract]){
  const {source,evidence}=view;
  const corruptions=[['read(','read_other('],['w[0]','w[1]'],['inputs[c]','inputs[0]'],
    ['acc[c]','acc[0]'],['residue_join(','residue_join_unknown('],['residue_finish','residue_zero'],
    ['gains.as_flattened()[0]','gains.as_flattened()[1]'],['gains[g][0]','gains[g][1]'],
    ['&x[0*V','&x[1*V'],['&inputs[c][0..','&inputs[c][1..'],['0..N','1..N'],
    ['acc.map','acc.reverse();acc.map'],['read(0)','read(1)'],['read(g)','read(0)']];
  for(const [a,b] of corruptions){
    const changed=source.replace(a,b);
    if(source===changed)continue;
    assert.throws(()=>lift(changed,evidence,units),a);
    rejected++;
  }
  assert.throws(()=>lift(source+'unbound',evidence,units));
  rejected++;
}
const array=x=>'['+[...Buffer.from(x.slice(7),'hex')].join(',')+']';
const work=mkdtempSync(join(tmpdir(),'prism-projection-'));
try{
  const input=join(work,'test.rs'),output=join(work,'test');
  const checkpoint=join(work,'checkpoint.rs');
  const code=codec(program.continuation,program.equivalence.observation);
  assert.equal(kappa(Buffer.from(code)),witness.publication.prior);
  assert.equal(kappa(Buffer.from(linked.files.checkpoint)),artifacts['.local/system/checkpoint.rs']);
  writeFileSync(checkpoint,code);
  writeFileSync(input,[
    'type Kappa=[u8;32];macro_rules! report{($($t:tt)*)=>{()}}',
    'const CONTINUATION_ID:Kappa='+array(receipt.continuation)+';',
    'const MEMBERS:&[Kappa]=&['+witness.members.map(m=>array(m.contract)).join(',')+'];',
    'mod resident {use super::*;',guard,'}','use resident::resolve_contract;',
    readFileSync('tests/guard.rs','utf8'),readFileSync('tests/records.rs','utf8')
  ].join('\n'));
  execFileSync('rustc',['--edition=2021','--test',input,'-o',output],{stdio:'inherit',env:{...process.env,PRISM_CHECKPOINT:checkpoint}});
  execFileSync(output,[],{stdio:'inherit'});
}finally{rmSync(work,{recursive:true,force:true})}
console.log('Rejected',rejected,'emitted read substitutions and',refusal.length,
  'invalid certificates. Confirmed invalidation under',invalidate.length,'dependency changes');
