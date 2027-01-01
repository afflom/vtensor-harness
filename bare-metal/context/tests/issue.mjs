import {derive as lowerFinite} from '../system/algebra.mjs';
import {execFileSync} from 'node:child_process';
import {linkEvents} from '../system/frontier.mjs';
import {decoderPrograms} from '../system/scope.mjs';
import {machine} from '../system/machine.mjs';
import {equivalence,recordBinding} from '../system/equivalence.mjs';
import {evolution,heads} from '../system/evolution.mjs';
import {streams} from '../system/streams.mjs';
import {scalars} from '../system/scalars.mjs';
import {checkScalars} from './scalars.mjs';
import {adapter} from "../system/frames.mjs";
import {meter} from '../system/extent.mjs';
import {integers} from "../system/integer.mjs";
import {activationPrograms} from '../system/packets.mjs';
// Run from bare-metal/context. Only publishes the public model definition
// and its address to Console. Independently replay both receipts before use.
import {existsSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {canonicalJson} from '../../../node_modules/prism-code/src/archive.mjs';
import {runtimeCompiler} from '../system/contract.mjs';
import {dispatch} from '../system/dispatch.mjs';
import {boardFiles,platformIdentity} from '../system/board.mjs';
import {reservation} from '../system/geometry.mjs';
import {contractions,readiness} from '../system/rows.mjs';
import {resolveProjection} from '../system/projections.mjs';
import {representations} from '../system/fields.mjs';
import {codec} from '../system/continuity.mjs';
import {ordered} from '../system/ordered.mjs';
import {folds,providerIdentity} from '../system/realize.mjs';
import assert from 'node:assert/strict';
import {frameABI,frameProgram} from '../system/operators.mjs';
import {consoleCall,writeRecord} from '../../../tools/qualify-flows.mjs';
const {admit,kappa}=await runtimeCompiler(resolve('../..'));
const read=p=>JSON.parse(readFileSync(p));
const board=admit(read('system/console.json'));
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const files=process.argv.slice(2);
// Connector and HTTPS transports consume the exact same admission model.
const request=files[0]==='--request';
if(request){
  files.shift();
  // Keep validation diagnostics out of the machine-readable request.
  console.log=console.error;
}
const detached=files[0]==='--response';
assert.ok(!(request&&detached),'choose a single transport direction');
const response=detached?read(files.splice(0,2)[1]):null;
if(detached)assert.deepEqual(Object.keys(response).sort(),['admission','surface']);
const advance=files[0]==='--advance';
if(advance)files.shift();
const output=files[0]==='--record' ? files.splice(0,2)[1] : null;
if(output!==null)assert.ok(output&&files.length===1,'one detached admission required');
const verify=files[0]==='--verify';
if(verify)files.shift();
if(request||detached)assert.equal(files.length,1,'one binding per connector exchange');
assert.ok(files.length,'expected board, workload or decoder documents');
for(const file of files) {
  const document=read(file);
  // Preserve the admitted input. Recomputing provider identities must
  // never rewrite a receipt during an independent Console replay.
  const sealed=verify?admit(document):null;
  const {modelKappa:old,...model}=structuredClone(document.admission?.prismModel??document);
  if(advance){
    assert(!verify&&document.admission,'advance requires a previously admitted model');
    admit(document);
    const parts=model.version.split('.').map(Number);
    assert.equal(parts.length,3);
    assert(parts.every(Number.isSafeInteger));
    model.facets.desiredState.version=model.version=[parts[0],parts[1]+1,0].join('.');
  }
  const x=model.facets.desiredState.execution;
  const name=model.facets.desiredState.identity.name;
  const decoder=x.capability==='decoder';
  const platform=x.capability==='platform';
  if(decoder) {
    execFileSync('python3',['-B','-c','import sys,json;sys.path.insert(0,"system");from cover import lower;lower(json.load(sys.stdin))'],
      {input:JSON.stringify(model.facets.desiredState.acquisition)});
    const changedBoard=x.runtime.platform!==read('checks/provider.json').platform;
    x.runtime.platform=read('checks/provider.json').platform;
    x.implementation=providerIdentity(kappa);
    if(advance&&changedBoard){
      const previous=readdirSync('checks').map(d=>'checks/'+d+'/')
        .filter(p=>existsSync(p+'decoder.json')&&read(p+'decoder.json').admission.prismModel.modelKappa===old);
      assert.equal(previous.length,1,'archive the unique admitted predecessor before advancing');
      const {scope,platform}=x.equivalence.substitutions;
      const parent=previous[0];
      const receipt=read(parent+'continuation.json');
      const source=read(parent+'decoder.json').admission.prismModel.facets.desiredState.execution;
      assert.notEqual(x.runtime.platform,source.runtime.platform);
      assert.equal(source.runtime.platform,read(parent+'board.json').admission.prismModel.modelKappa);
      platform.evidence.unshift(kappa(readFileSync(parent+'continuation.json')));
      for(const [key,pair] of Object.entries(platform.bindings)){
        pair[0]=receipt.artifacts[key];
        pair[1]=kappa(readFileSync(key));
      }
      const programs=decoderPrograms(board.execution.workloads,x.relations,scope.domain,x.runtime.sequence);
      const observations=Object.fromEntries([...programs].map(([name,program])=>[name,program.observation]));
      assert.deepEqual(scope.observations,observations,'unexpected change of observation law');
    }
    if(advance){
      // Re-project a changed compiler against its original admitted operands.
      // Reusing the preceding output as a fresh input would charge it twice.
      const evidence=x.equivalence.substitutions.algebra?.evidence;
      const previous=readdirSync('checks').map(d=>'checks/'+d+'/')
        .filter(p=>evidence
          ?existsSync(p+'continuation.json')&&kappa(readFileSync(p+'continuation.json'))===evidence
          :existsSync(p+'decoder.json')&&read(p+'decoder.json').admission.prismModel.modelKappa===old);
      assert.equal(previous.length,1,'missing or ambiguous placement origin');
      const path=previous[0]+'continuation.json';
      x.equivalence.substitutions.algebra=lowerFinite(x,representations(x.representations,board.execution.projection).units,kappa,kappa(readFileSync(path)),path).witness;
    }
    const {scope}=equivalence(x,representations(x.representations,board.execution.projection).units,kappa,board.execution.workloads);
    const projection=await resolveProjection(resolve('../..'));
    const rules=x.equivalence.substitutions;
    const lowered=machine(x.runtime,projection.relations,scope.programs,projection,admit(read('system/board.json')),
      rules.fold.domain,x.ordered,scope.domain.traversal,rules.successors.domain,rules.walk.domain);
    linkEvents(board,rules.frontier.domain.lifecycle);
    recordBinding(x,kappa,{plans:projection.plans,body:lowered.machine,producer:readFileSync('src/decode.rs','utf8')});
    evolution(x.evolution,kappa);
    heads(x.evolution,admit(read('system/arithmetic.json')).execution);
    streams(x,admit(read('system/arithmetic.json')).execution,kappa);
    checkScalars(x.scalars,admit(read('system/arithmetic.json')).execution,kappa);
  }
  if(platform&&advance)x.dispatch=dispatch(x.frames);
  if(platform)x.implementation=platformIdentity(kappa);
  const prismModel={...model,modelKappa:kappa(Buffer.from(canonicalJson(model)))};
  if(verify)assert.equal(prismModel.modelKappa,sealed.modelKappa,'implementation drift');
  if(request){
    process.stdout.write(JSON.stringify(prismModel)+'\n');
    continue;
  }
  const admission=response?response.admission:await consoleCall('prism_model_graph',{action:'validate_completeness',prismModel});
  const surface=response?response.surface:await consoleCall('prism_emit_surface',{prismModel,accept:'application/wasm'});
  const record={admission,surface};
  const graph=admit(record);
  const {modelKappa}=graph;
  assert.equal(modelKappa,prismModel.modelKappa,'unexpected Console model');
  assert.equal(x.provider,board.modelKappa,'wrong provider');
  for(const field of ['states','events','initial','cells'])
    assert.deepEqual(graph[field],board[field],'different lifecycle');
  if(platform)boardFiles(graph);
  else if(decoder){
    const {units}=representations(x.representations,board.execution.projection);
    const integer=integers(x.integer,units,kappa);
    meter(x.runtime.storage.measurement);
    const resolved=await resolveProjection(resolve('../..'));
    readiness(x.readiness,resolved.plans,resolved.relations);
    const {layouts}=contractions(x.contractions,resolved,units,integer.outputs);
    activationPrograms(x.activations,resolved,layouts,kappa);
    codec(x.continuation,x.equivalence.observation);
    folds(x.indexed,kappa);
    scalars(x.scalars,admit(read('system/arithmetic.json')).execution,kappa);
    ordered(x.ordered,x.maps,admit(read('system/arithmetic.json')).execution);
    reservation(model.facets.desiredState.reservation,admit(read('system/board.json')).execution,x.continuation.wordBits);
  }
  else {
    const grants=admit(read('system/board.json')).execution.frames;
    const abi=frameABI(x,kappa,grants);
    assert.ok(Object.keys(x.workloads).length,'empty workload');
    for(const [entry,workload] of Object.entries(x.workloads)) {
      assert.ok(Object.keys(workload.observations).length,'empty observation');
      for(const name of Object.keys(workload.observations))
        adapter(frameProgram(x.workloads,x.capability,entry,name,{[x.capability]:abi}).transport);
    }
  }
  if(verify){
    assert.equal(surface.blake3,document.surface.blake3,'different executable digest');
    assert.equal(surface.bodyBase64,document.surface.bodyBase64,'different Wasm lifecycle');
    console.log(name,modelKappa,surface.bytes,document.surface.specVersion,surface.specVersion);
    continue;
  }
  console.log(name,modelKappa,surface.bytes);
  if(output) {
    writeFileSync(output,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
    continue;
  }
  if(decoder||platform) {
    const path=platform?'system/board.json':'system/decoder.json';
    writeRecord(path,record);
    const pins=read('checks/provider.json');
    pins[x.capability]=modelKappa;
    pins[x.capability+'Record']=sha(path);
    writeRecord('checks/provider.json',pins);
  } else {
    if(!/^prism-board-[a-z]+$/.test(name))throw Error('invalid frame identity');
    const path='examples/'+name.slice('prism-board-'.length);
    writeRecord(path+'.json',record);
    writeFileSync(path+'.kappa',modelKappa+'\n');
  }
}
