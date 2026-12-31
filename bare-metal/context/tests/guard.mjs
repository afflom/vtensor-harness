// Audit the actual continuation guard separately from the compiler's
// source projection. Rebuild the finite decision and exercise it in Rust.
import assert from 'node:assert/strict';
import {verifyWords} from './alphabet.mjs';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {compiler,runtimeCompiler} from '../system/contract.mjs';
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
const linked=linkDecoder(contract,linkArithmetic(contract,read('system/arithmetic.json')),graph);
const sources={plans:linked.plans,body:linked.files.machine,producer:readFileSync('src/decode.rs','utf8')};
const proof=x=>closure(x,units,kappa,canonicalJson,workloads,sources);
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
  const fields=processor.split(label(program.runtime.platform));
  assert.equal(fields.length,2);
  for(const {identity,stamp,readers} of witness.platform.predecessors){
    const sealed=Object.entries(readers).every(([file,digest])=>digest===artifacts[file]);
    const old=fields.join(label(identity))+(sealed?'pub struct Bank {'+bank:'');
    assert.equal(kappa(Buffer.from(old)),stamp);
    assert.notEqual(kappa(Buffer.from(old+' ')),stamp);
  }
  assert.equal(kappa(Buffer.from(target)),witness.platform.linked);
  const activation=readFileSync('.local/system/activation.rs','utf8');
  assert.ok(activation.endsWith(guard));
  const [,bytes]=activation.match(/^const CONTINUATION_ID: .*?=\[([0-9,]+)\];$/m);
  assert.equal('blake3:'+Buffer.from(bytes.split(',').map(Number)).toString('hex'),witness.normal);
}
const altered=kappa(Buffer.from('substitution'));
const refusal=[
  b=>delete b.program.equivalence,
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
  b=>b.program.equivalence.substitutions.scope.resolution=altered,
  b=>b.program.equivalence.substitutions.scope.domain.operations.feed.results[0].invokes=[],
  b=>b.program.equivalence.substitutions.scope.domain.operations.advance_state.results.reverse(),
  b=>b.program.equivalence.substitutions.scope.domain.operations.advance_state.results[0].reads.push('terms'),
  b=>b.program.equivalence.substitutions.scope.domain.activation.pop(),
  b=>b.artifacts['.local/system/workloads.rs']=altered,
  b=>b.program.equivalence.substitutions.platform.evidence.shift(),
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
  b=>b.program.equivalence.substitutions.platform.bindings['src/runtime.rs'].reverse(),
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
  b=>b.program.evolution={},
  b=>b.program.grammar={},
  b=>b.artifacts['src/session.rs']=altered,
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
  assert.equal(kappa(Buffer.from(code)),artifacts['.local/system/checkpoint.rs']);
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
