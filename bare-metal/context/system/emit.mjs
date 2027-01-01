import {validateHeads} from './evolution.mjs';
import {verifyWork} from './algebra.mjs';
import {linker} from './layout.mjs';
import {placement} from './extent.mjs';
import {linkRows,parameterPlan,parameterBindings} from './rows.mjs';
import {strides} from './fields.mjs';
import {planeScan} from './scalars.mjs';
import {stageTable} from './walk.mjs';
import {profiles,reservation} from './geometry.mjs';
import {closure} from './equivalence.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {compileLanguage} from './language.mjs';
// Link only the verified projection. The generic SDK source retains its
// original provenance. Its complete behavior must match this board model.
import assert from 'node:assert/strict';
import {writePrograms} from './realize.mjs';
import {footprint,sharedRuns} from './scope.mjs';
import fs from 'node:fs';
import {compiler,replay} from './contract.mjs';
const {admit,linkArithmetic,linkDecoder,kappa,substrateKappa} = await compiler(process.argv[2]);
const {console:evidence,source,ports,bindings,page,catalog,geometry,operands,slots}=JSON.parse(await new Response(process.stdin).text());
const graph=admit(JSON.parse(evidence));
replay(graph,source);
const {modelKappa,states,events}=graph;
const dir='.local/system/';
const numerical=linkArithmetic(graph,JSON.parse(fs.readFileSync('system/arithmetic.json')));
const issued=JSON.parse(fs.readFileSync('system/decoder.json'));
const decoder=linkDecoder(graph,numerical,issued);
const {programs,relations}=decoder;
const rowBytes=strides(decoder.units,operands);
const rowPlans=linkRows(decoder.uses,ports,slots,operands,decoder.units,decoder.tags);
const constants=parameterPlan(decoder.needs,ports,slots,operands,decoder.units);
const shared=sharedRuns(programs,bindings,page,relations,decoder.scope,decoder.sequence);
const grants=placement(issued.admission.prismModel.facets.desiredState.execution.readiness.operands,
  decoder.needs,ports,slots,operands,page);
assert.deepEqual(grants.union,shared,'address closure differs from sealed mapping');
for(const i of constants.activation) {
  const [off,len]=operands[i];
  assert.ok(shared.some(([lo,hi])=>lo*page<=off&&off+len<=hi*page),
    'activation operand outside immutable domain');
}
const weights=operands.map(([off,len,fmt,n,rows,count,pitch],i)=>
  'Weight{disk:0,off:'+off+',len:'+len+',fmt:'+fmt+',n:'+n+',rows:'+rows+
  ',count:'+count+',pitch:'+pitch+',stride:'+rowBytes[i]+',program:'+rowPlans[i]+',scalar:'+
  (decoder.units.get(fmt).scalar?'Some(table::Table::bind('+[fmt,rowBytes[i],n].join(',')+'))':'None')+'}');
assert.equal(catalog.filter(x=>x==='LINKED').length,1);
const linked=grants.source+decoder.files.kinds+parameterBindings(constants)+'\n'+'static LINKED:&[Weight]=&['+weights.join(',\n')+'];';
catalog[catalog.indexOf('LINKED')]=linked;
fs.writeFileSync(dir+'linked.rs',linked);
assert.deepEqual(ports,relations.ports);
decoder.files.language=compileLanguage(decoder.grammar,decoder.language);
writePrograms(dir,decoder);
fs.writeFileSync(dir+'virt.ld',linker(decoder.platform.memory));
console.log('Admitted decoder',decoder.id, 'implementation', relations.ports.length, 'ports');
console.log('Admitted arithmetic',numerical.id);
fs.writeFileSync(dir+'arithmetic.rs',numerical.source);
fs.writeFileSync(dir+'lifecycle.rs',source);
fs.writeFileSync(dir+'dispatch.rs',graph.dispatch+
  'pub const DECODER:&str="'+decoder.id+'";\n'+
  'pub const ARITHMETIC:&str="'+numerical.id+'";\n');
fs.writeFileSync(dir+'shared.json',JSON.stringify(shared));
fs.writeFileSync(dir+'regions.json',JSON.stringify(Object.fromEntries(
  [...programs.keys()].map(key=>[key,footprint(programs,key)]))));
for (const [key,p] of programs) console.log('Demand',key,p.calls.join(' '));
const desired=issued.admission.prismModel.facets.desiredState;
const contexts=[...catalog.join('\n').matchAll(/^pub const CONTEXT:usize=(\d+);$/gm)];
assert.equal(contexts.length,1,'missing or ambiguous context domain');
verifyWork(desired.execution.equivalence.substitutions.algebra.price,decoder.units,operands,
  BigInt(contexts[0][1]),desired.execution.continuation.wordBits);
const resolveExtent=reservation(desired.reservation,decoder.platform,desired.execution.continuation.wordBits);
const {functions,scan}=desired.execution.scalars;
const {lanes:planeCount}=planeScan(scan,functions);
validateHeads(desired.execution.evolution,relations.inputs,geometry);
if(geometry.scan){
  const {idx,idxHeads,d,theta,rotary,heads,groups,top}=geometry.scan;
  for(const n of [idx,d,heads,groups,idxHeads,idx*idxHeads,d*groups,d*heads*desired.execution.streams.reduce.projection.length,heads*groups])
    assert.ok(Number.isSafeInteger(n)&&n>0,'invalid grouped stream geometry');
  assert.ok(Number.isSafeInteger(top)&&top>=0,'invalid index budget');
  assert.ok(Number.isSafeInteger(rotary)&&rotary>0&&rotary%planeCount===0&&rotary<=d&&rotary<=idx,'invalid scan partition');
  assert.ok(Number.isFinite(theta)&&theta>0,'invalid scan base');
  geometry.phase=rotary/planeCount*functions[scan.observe].result.length;
}else geometry.phase=0;
const stages=JSON.parse(fs.readFileSync(dir+'stages.json'));
fs.writeFileSync(dir+'stages.rs',stageTable(stages,geometry));
const profile=profiles(resolveExtent,programs,decoder.regions,geometry);
fs.writeFileSync(dir+'profiles.json',JSON.stringify(profile,null,2)+'\n');
const digest=(paths)=>kappa(Buffer.from(JSON.stringify(paths.map(path=>[path,kappa(fs.readFileSync(path))]))));
const root=digest([dir+'graph.json',dir+'image.pages',dir+'stages.json']);
const binding=digest(['system/decoder.json','system/relations.mjs','system/realize.mjs',...Object.keys(decoder.files).map(name=>dir+name+'.rs'),'system/numerics.mjs','system/arithmetic.json',dir+'arithmetic.rs','system/operators.mjs','system/scope.mjs','system/successors.mjs','system/records.mjs','system/chain.mjs','system/regions.mjs','system/frontier.mjs','system/walk.mjs',dir+'stages.rs','system/workloads.mjs',dir+'regions.json',dir+'profiles.json','system/projections.mjs',dir+'dispatch.rs','system/contract.mjs','system/emit.mjs','system/emit.py','system/model.py','checks/provider.json','system/immutable.py','system/boot.py','system/topology.py','system/media.py',dir+'shared.json','Cargo.lock','checks/generated.json',dir+'provider.rs',dir+'lifecycle.rs','../src/boot.rs',...fs.readdirSync('src').sort().map(n=>'src/'+n)]);
const surfaceId=kappa(Buffer.from(JSON.stringify([binding,substrateKappa,kappa(Buffer.from(evidence))])));
const {canonicalJson}=await import(pathToFileURL(resolve(process.argv[2],'node_modules/prism-code/src/archive.mjs')));
const {facets}=issued.admission.prismModel;
// Bind every mathematical output, the executable SDK and remaining Rust
// consumers. Keep provenance-only release stamps and launcher source out
// of the state type. The activation still binds the complete implementation.
const inputs=['Cargo.lock','Cargo.toml','checks/generated.json','checkpoint.json',
  ...fs.readdirSync('src').map(name=>'src/'+name),
  ...Object.keys(decoder.files).map(name=>dir+name+'.rs'),
  ...['ops','provider','arithmetic','lifecycle'].map(name=>dir+name+'.rs')];
const artifacts=Object.fromEntries(inputs.map(name=>[name,kappa(fs.readFileSync(name))]));
artifacts.dispatch=kappa(Buffer.from(graph.dispatch));
artifacts.catalog=kappa(Buffer.from(canonicalJson(catalog)));
artifacts.substrate=substrateKappa;
const state={model:modelKappa,weights:root,program:facets.desiredState.execution,
  authority:{...facets.authorization,
    platform:JSON.parse(fs.readFileSync('system/board.json')).admission.prismModel.facets.authorization,
    operator:issued.admission.prismModel.operator},artifacts};
const {continuation,witness,guard}=closure(state,decoder.units,kappa,canonicalJson,graph.execution.workloads,
  {plans:decoder.plans,body:decoder.files.machine,producer:fs.readFileSync('src/decode.rs','utf8')});
fs.writeFileSync(dir+'continuation.json',JSON.stringify({continuation,modelKappa,root,surfaceId,artifacts,witness},null,2)+'\n');
const fields=[modelKappa,root,surfaceId].map(k=>Buffer.from(k.slice('blake3:'.length),'hex'));
// Activation::encode appends available and active workers as LE u32s.
const serial = {available:1,workers:1};
const lanes=Buffer.alloc(Object.keys(serial).length*Uint32Array.BYTES_PER_ELEMENT);
Object.values(serial).forEach((n,i)=>lanes.writeUInt32LE(n,i*Uint32Array.BYTES_PER_ELEMENT));
const id=kappa(Buffer.concat([...fields,lanes]));
fs.writeFileSync(dir+'root',root);
fs.writeFileSync(dir+'activation.rs',[...fields,Buffer.from(id.slice('blake3:'.length),'hex'),Buffer.from(continuation.slice(7),'hex')].map((v,i)=>'const '+['MODEL_ID','WEIGHT_ID','SURFACE_ID','SERIAL_ID','CONTINUATION_ID'][i]+': [u8;32]=['+[...v].join()+'];').join('\n')+'\n'+guard);
console.log(root,id,states.length*events.length,'lifecycle checks');
