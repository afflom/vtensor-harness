import {joinedFlow} from './joined-flow.mjs';
import {physicalFrame} from './physical-frame.mjs';
import {reconstruct} from './imports.mjs';
import {grantFlow,disclosures} from './grant-flow.mjs';
import {ingressFlow} from './ingress-flow.mjs';
import {ancestryFlow} from './ancestry-flow.mjs';
import {storeFlow} from './residency-flow.mjs';
import {productFlow} from './resolution-flow.mjs';
import {frontierFlow} from './frontier-flow.mjs';
import {walkFlow} from './walk-flow.mjs';
import {recordingFlow} from './recording-flow.mjs';
import {resolveProjection} from '../system/projections.mjs';
import {scopeFlow} from './scope-flow.mjs';
import {foldFlow} from './fold-flow.mjs';
import {bankFlow} from './bank-flow.mjs';
import {transferFlow} from './equivalence-flow.mjs';
import {residueFlow} from './residue-flow.mjs';
import {evolutionFlow} from './evolution-flow.mjs';
import {streamFlow} from './stream-flow.mjs';
// Independent workflow projection from the admitted postconditions. Bind
// each occurrence to its owning ABI and the exact checked ELF function.
// Two consumers of the same law need separate dynamic synchronization.
import assert from 'node:assert/strict';
import {scalarFlow} from './scalar-flow.mjs';
import {existsSync,mkdirSync,readFileSync,unlinkSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {runtimeCompiler} from '../system/contract.mjs';
const harness=resolve(process.env.HARNESS||'../..');
const {issue,prepareCheck,consoleCall,writeRecord}=await import(join(harness,'tools/qualify-flows.mjs'));
const {canonicalJson}=await import(join(harness,'node_modules/prism-code/src/archive.mjs'));
const {admit,kappa}=await runtimeCompiler(harness);
const hash=x=>kappa(Buffer.from(canonicalJson(x)));
const read=name=>JSON.parse(readFileSync(name));
const [directory,...args]=process.argv.slice(2);
const supplied=args[0]==='--input';
if(supplied)args.shift();
const [mode]=args;
assert.ok(directory&&args.length<=1&&[undefined,'--issue','--verify','--audit','--plan','--stage-plan','--custody-plan'].includes(mode));
const platformRecord=read(supplied?0:'system/board.json');
const board=admit(platformRecord);
const {modelKappa:platform,execution}=board;
const {observations:{facts,demands},irq}=execution;
const code=read(join(directory,'processor.json'));
const {functions}=code.processor;
const steps=[],identities=new Set();
function bind(id,value,requires) {
  assert.ok(!identities.has(id));
  identities.add(id);
  steps.push(Object.freeze({id,requires:Object.freeze([...requires]),payloadKappa:hash({platform,value})}));
  return id;
}
// One board admission authorizes every dependent observation. Only after
// that barrier can per-owner effects and indexed routes be resolved.
const admitted=bind('platform',{platform,implementation:execution.implementation},[]);
const services=[],used=new Set();
const owner=execution.bank
  ?bankFlow(bind,execution,admitted,read(join(directory,'planning.json')).artifacts.platform)
  :admitted;
for(const [abi,[owner,root]] of Object.entries(demands).sort()) {
  const grant=bind(abi+'.owner',{abi,owner},[admitted]);
  const inputs=new Map(),stack=new Set();
  function need(name) {
    assert.ok(!stack.has(name)&&Object.hasOwn(facts,name));
    if(inputs.has(name))return inputs.get(name);
    const [effect,target,prior]=facts[name];
    stack.add(name);
    used.add(name);
    const parents=prior.map(need).sort();
    const key=bind(abi+'.fact.'+name,{abi,owner,effect,target},parents.length?parents:[grant]);
    stack.delete(name);
    inputs.set(name,key);
    return key;
  }
  const fn=functions['prism_'+abi];
  assert.ok(fn&&fn.operations.length===fn.instructions);
  services.push(bind(abi+'.linked',{abi,fn},[need(root)]));
}
assert.equal(used.size,Object.keys(facts).length);
const routing=bind('routes.owner',{banks:irq.banks,signal:irq.doorbell},[admitted]);
const fields=new Map();
function bank(name) {
  assert.ok(!fields.has(name)&&Object.hasOwn(irq.banks,name));
  fields.set(name,null);
  const prior=irq.routing[name].map(parent=>fields.has(parent)?fields.get(parent):bank(parent));
  assert.ok(prior.every(Boolean));
  const id=bind('routes.'+name,{name,base:irq[name],field:irq.banks[name]},prior.length?prior:[routing]);
  fields.set(name,id);
  return id;
}
services.push(bank('enable'));
assert.equal(fields.size,Object.keys(irq.banks).length);
// A path is a guarded dependency chain, not a claim that all outcomes
// fire at run time. Commit to both the guard and every predecessor.
if(Object.hasOwn(execution,'claims')) {
  const {ownership,publish,cases,until}=execution.claims;
  const register=bind('grant.domain',{ownership,until,registers:execution.transport.registers,
    events:execution.transport.events},[admitted]);
  function path(name,guard,steps,predecessor) {
    for(const [index,op] of steps.entries()) {
      const deps=[predecessor];
      if(op==='enable')deps.push('routes.enable');
      if(op==='barrier')deps.push('publish.linked');
      if(op==='retire')deps.push('complete.linked');
      predecessor=bind(name+'.'+index,{guard,op},deps);
    }
    return predecessor;
  }
  const grant=path('grant','primary publication',publish,register);
  const outcomes=[];
  for(const [guard,steps] of Object.entries(cases).sort()) {
    const key=guard.replace(' ','.');
    const sources=['claim.linked',guard.endsWith('device')?grant:'listen.linked'];
    const domain=bind(key+'.guard',{guard},sources);
    outcomes.push(path(key,guard,steps,domain));
  }
  const proof=read(join(directory,'dispatch.json'));
  assert.equal(proof.firmware,code.firmware);
  assert.match(proof.body,/^[a-f0-9]{64}$/);
  assert.ok(Number.isSafeInteger(proof.instructions)&&proof.instructions>0);
  assert.ok(Number.isSafeInteger(proof.address)&&proof.address>0);
  assert.ok(proof.calls.length>0&&proof.calls.every(pc=>proof.refused.includes(pc)));
  for(const sites of [proof.calls,proof.refused]){
    assert.deepEqual(sites,[...new Set(sites)].sort((a,b)=>a-b));
    for(const pc of sites){
      const offset=pc-proof.address;
      assert.ok(Number.isSafeInteger(pc)&&offset>=0&&offset%4===0&&offset/4<proof.instructions);
    }
  }
  services.push(bind('dispatch.linked',proof,outcomes));
}
// Independently unfold the demand graph. A feature page is a finite
// configuration identity. Runtime request counts and completion batches
// stay symbolic, including their complete indexed bodies.
if(Object.hasOwn(execution.transport,'transactions')){
  const {transactions,features,...wire}=execution.transport;
  const {artifacts}=read(join(directory,'planning.json'));
  const origin=bind('transport.domain',{wire,features},[admitted]);
  const covered=new Set(),stack=new Set();
  const pages=[...new Set(Object.values(features).map(bit=>Math.floor(bit/32)))].sort((a,b)=>a-b);
  function demand(name,parents,index=null){
    assert.ok(Object.hasOwn(transactions,name)&&!stack.has(name));
    covered.add(name);
    stack.add(name);
    const {owner,result,facts}=transactions[name];
    const prefix='transport.'+name+(index===null?'':'.'+index);
    const grant=bind(prefix+'.owner',{owner,index},parents);
    const seen=new Map();
    function fact(id){
      assert.ok(Object.hasOwn(facts,id));
      if(seen.has(id)){
        assert.ok(seen.get(id),'recursive transport fact');
        return seen.get(id);
      }
      seen.set(id,null);
      const deps=facts[id].map(fact).sort();
      if(!deps.length)deps.push(grant);
      if(id.startsWith('visible.'))deps.push('dma.linked');
      if(id==='bound.signal')deps.push('grant.'+(execution.claims.publish.length-1));
      if(id==='observed.signal')deps.push('dispatch.linked');
      const [kind,domain]=id.split('.');
      if(kind==='indexed'||kind==='until'){
        if(domain==='banks'){
          // All selectors access the same MMIO words.
          for(const page of pages)deps.splice(0,deps.length,demand(domain,deps.slice(),page));
        } else deps.push(demand(domain,deps.slice()));
      }
      const bound=bind(prefix+'.'+id,{id,owner,index},deps);
      seen.set(id,bound);
      return bound;
    }
    const output=fact(result);
    assert.equal(seen.size,Object.keys(facts).length);
    stack.delete(name);
    return output;
  }
  const candidate=demand('probe',[origin]);
  const service=demand('activate',[candidate]);
  const release=demand('withdraw',[demand('submit',[service])]);
  assert.equal(covered.size,Object.keys(transactions).length);
  assert.ok(artifacts.device.bytes>0&&artifacts.storage.bytes>0);
  const dma=read(join(directory,'dma.json'));
  assert.equal(dma.firmware,code.firmware);
  assert.deepEqual(Object.keys(dma.regions).sort(),['activation','submission','withdrawal']);
  const physical=[];
  for(const [name,region] of Object.entries(dma.regions).sort()){
    assert.match(region.digest,/^[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(region.start)&&region.start>0&&region.start%4===0);
    assert.ok(Number.isSafeInteger(region.bytes)&&region.bytes>0&&region.bytes%4===0);
    assert.ok(region.refused.length>0);
    assert.deepEqual(region.refused,[...new Set(region.refused)].sort((a,b)=>a-b));
    for(const site of region.refused)assert.ok(Number.isSafeInteger(site)&&site%4===0&&
        region.start<=site&&site<region.start+region.bytes);
    physical.push(bind('transport.checked.'+name,region,[release]));
  }
  services.push(bind('transport.linked',{device:artifacts.device,storage:artifacts.storage},physical));
}
// Demand a single physical partition across all owners. The linked target
// must prove the primary guard on both allocation and retirement.
if(Object.hasOwn(execution,'extents')){
  const x=execution.extents;
  const linked=read(join(directory,'partition.json'));
  const {artifacts}=read(join(directory,'planning.json'));
  assert.equal(linked.firmware,code.firmware);
  assert.equal(linked.affinity,functions.prism_affinity.address);
  assert.deepEqual(Object.keys(linked.regions).sort(),['alloc','dealloc']);
  const root=bind('space.domain',{owner:x.owner,domain:x.domain,affinity:functions.prism_affinity},[owner]);
  const representation=bind('space.representation',{free:x.free,record:x.record,normal:x.normal,suffix:x.suffix},[root]);
  const width=bind('space.width',x.width,[representation]);
  const alignment=bind('space.alignment',x.alignment,[representation]);
  const start=bind('space.start',x.acquire.start,[alignment]);
  const fit=bind('space.fits',x.acquire.fits,[start,width]);
  const resolution=[fit];
  if(x.index){
    const {keys,children,height,largest,rankStorage,shape,balance,erase,prune,order}=x.index;
    const fields=bind('space.coordinates',{keys,children},[representation]);
    const rank=bind('space.height',height,[fields]);
    const maximum=bind('space.maximum',largest,[width,fields]);
    const packing=bind('space.residues',rankStorage,[rank,maximum]);
    const rotation=bind('space.rotate',{shape,balance},[packing]);
    const splice=bind('space.erase',erase,[rotation]);
    resolution.push(bind('space.search',{prune,order},[splice,maximum,fit]));
  }
  const witness=bind('space.witness',x.acquire.witness,resolution);
  const grant=bind('space.difference',x.acquire.result,[witness]);
  const retire=bind('space.union',x.retire,[grant]);
  const boundary=bind('space.charged',x.reserve.charge,[grant,retire]);
  const capacity=bind('space.capacity',{first:x.first,limit:x.limit,result:x.capacity},[boundary]);
  const borrow=bind('space.borrow',x.borrow,[capacity]);
  const release=bind('space.revoked',x.reserve.evidence,[borrow,retire]);
  const visible=bind('space.visible',x.reserve.release,[release]);
  const evidence=[];
  const functionsByAddress=new Map();
  if(x.index)assert.deepEqual(Object.keys(linked.helpers).sort(),['first','join','patch']);
  const entries=Object.entries({...linked.regions,...(x.index?linked.helpers:{})}).sort();
  for(const [op,region] of entries){
    const helper=!Object.hasOwn(linked.regions,op);
    assert.match(region.digest,/^[0-9a-f]{64}$/);
    const {address,bytes}=region;
    assert.ok([address,bytes].every(v=>Number.isSafeInteger(v)&&v>0&&v%4===0));
    assert.ok(!functionsByAddress.has(address));
    functionsByAddress.set(address,op);
    assert.equal(region.guards.length===0,helper);
    assert.ok(region.stores.length>0);
    const sitesByKind=[region.guards,region.stores];
    if(x.index)sitesByKind.push(region.calls.map(([from])=>from));
    for(const sites of sitesByKind){
      assert.deepEqual(sites,[...new Set(sites)].sort((a,b)=>a-b));
      for(const pc of sites)assert.ok(Number.isSafeInteger(pc)&&pc%4===0&&pc>=address&&pc<address+bytes);
    }
    evidence.push(bind('space.'+op,region,[root,helper?resolution.at(-1):op==='alloc'?grant:retire]));
  }
  if(x.index){
    const reached=new Set(Object.keys(linked.regions).sort());
    const regions=Object.fromEntries(entries);
    const edges=[];
    for(const op of reached)for(const [pc,target] of regions[op].calls){
      const callee=functionsByAddress.get(target);
      assert.ok(Object.hasOwn(linked.helpers,callee));
      reached.add(callee);
      edges.push({op,pc,callee});
    }
    assert.equal(reached.size,entries.length);
    const calls=bind('space.calls',edges,[...evidence]);
    assert.equal(linked.stack.capacity,code.stack);
    assert.ok(Number.isSafeInteger(linked.stack.allocatorBytes)&&linked.stack.allocatorBytes>0&&
      linked.stack.allocatorBytes<=code.stack);
    evidence.push(bind('space.stack',linked.stack,[calls]));
  }
  services.push(bind('space.linked',{observations:x.observations,source:artifacts.platform},
    [visible,...evidence]));
}
// Independently derive the dependency closure needed to link a freestanding image.
// Edge order carries no meaning for independent compilation inputs.
if(execution.frameUnit){
  const {target,dialect,runtime,linkage,interfaces,configuration,origins}=execution.frameUnit;
  const environment=bind('unit.environment',{target,dialect,runtime,origins},[owner]);
  const resolved=new Map(),pending=new Set();
  function project(key){
    if(resolved.has(key))return resolved.get(key);
    assert.ok(!pending.has(key)&&Object.hasOwn(linkage,key)&&Object.hasOwn(interfaces,key));
    pending.add(key);
    const needs=[...interfaces[key]].sort().map(project);
    pending.delete(key);
    const fact=bind('unit.input.'+key,{key,kind:linkage[key]},[environment,...needs]);
    resolved.set(key,fact);
    return fact;
  }
  const root=project(configuration.from[0]);
  assert.equal(resolved.size,Object.keys(linkage).length);
  assert.equal(resolved.size,Object.keys(interfaces).length);
  const segment=execution.memory.sections.find(([s])=>s===configuration.section);
  assert.ok(segment&&segment[1]==='load');
  const exposed=bind('unit.export',{configuration,segment},[root]);
  const inventory=read(join(directory,'programs.json'));
  const images=read(join(directory,'program-images.json'));
  assert.equal(inventory.platform,platform);
  const programs=new Map(inventory.results.map(row=>[row.program,row]));
  assert.equal(programs.size,inventory.results.length);
  assert.ok(programs.size>0);
  assert.deepEqual(Object.keys(images).sort(),[...programs.keys()].sort());
  const compiled=Object.entries(images).sort().map(([key,image])=>{
    assert.equal(image.ownership.firmware,image.sha256);
    assert.match(image.sha256,/^[0-9a-f]{64}$/);
    assert.match(image.ownership.proof,/^[0-9a-f]{64}$/);
    const program=programs.get(key);
    if(execution.bank){
      assert.ok(Array.isArray(program.leases));
      const abi=image.ownership.entries.join('/');
      assert.ok(['acquire/retire','alloc/dealloc'].includes(abi)||
        (!program.leases.length&&['acquire','alloc'].includes(abi)),'unbound allocator lifetime');
    }
    return bind('unit.image.'+key.split(':')[1],{program,image},[exposed]);
  });
  const executable=bind('unit.closure',{platform},compiled);
  services.push(executable);
  if(execution.bank){
    const trial=read(join(directory,'diskless.json'));
    const {source,results}=read(join(directory,'bank-refusals.json'));
    assert.equal(source,trial.sha256);
    assert.ok(Object.keys(results).length);
    const launch=bind('bank.launch',{source,command:trial.launch},[owner,executable]);
    const failures=Object.entries(results).sort().map(([name,caseResult])=>{
      assert.equal(caseResult.first,execution.fault+' invalid boot bank');
      assert.notEqual(caseResult.image,source);
      assert.ok(typeof caseResult.value==='string'&&String(BigInt(caseResult.value))===caseResult.value);
      return bind('bank.refusal.'+name,caseResult,[launch]);
    });
    services.push(bind('bank.refused',{platform},failures));
  }
  if(execution.frames.observation){
    const rule=bind('unit.cursor.law',execution.frames.observation,[environment]);
    const trials=read(join(directory,'cursor.json'));
    assert.ok(Object.keys(trials).length);
    const witnesses=Object.entries(trials).sort().map(([key,{program,launch,trial,inputs}],index)=>{
      assert.equal(program,images[key].sha256);
      assert.ok(trial.events.includes('PROGRAM '+key)&&trial.events.includes('PLATFORM '+platform));
      const image='unit.image.'+key.split(':')[1];
      const ready=trial.events.indexOf('READY Ready');
      assert.ok(ready>0);
      const activation=trial.events.slice(0,ready+1);
      const capacity=bind('unit.cursor.grant.'+index,{program,launch,activation,seal:trial.sha256},[rule,image]);
      // Each subsequent read depends on settlement and renewed readiness.
      let predecessor=capacity, start=ready+1;
      for(const [i,input] of inputs.entries()){
        const request=bind('unit.cursor.input.'+index+'.'+i,input,[predecessor]);
        const end=trial.events.indexOf('READY Ready',start);
        assert.ok(end>start);
        assert.equal(trial.events[end-1],'SETTLED '+(i+1)+' Ready');
        const outcome=trial.events.slice(start,end+1);
        assert.deepEqual(outcome.filter(e=>/^(VALUE|REFUSAL|REJECT|FAIL) /.test(e)),[input.expected]);
        predecessor=bind('unit.cursor.output.'+index+'.'+i,outcome,[request]);
        start=end+1;
      }
      assert.equal(trial.events.at(-1),'DONE requests '+inputs.length+' state Cold');
      return bind('unit.cursor.release.'+index,trial.events.slice(start),[predecessor]);
    });
    services.push(bind('unit.cursor.settled',{platform},witnesses));
  }
  const evidence=join(directory,'standalone.json');
  if(existsSync(evidence)){
    const {program,launch,trial,domain,bootReserved}=read(evidence);
    const [key]=Object.keys(images).filter(k=>images[k].sha256===program);
    assert.ok(key);
    assert.match(trial.sha256,/^[0-9a-f]{64}$/);
    assert.ok(trial.events.includes('PROGRAM '+key));
    assert.ok(trial.events.includes('PLATFORM '+platform));
    const predecessor='unit.image.'+key.split(':')[1];
    const boot=bind('unit.standalone.boot',{launch,program,bootReserved,seal:trial.sha256},[predecessor]);
    const demand=bind('unit.standalone.demand',domain,[predecessor]);
    const results=trial.events.filter(e=>/^(VALUE|REFUSAL|REJECT|SETTLED|DONE) /.test(e));
    services.push(bind('unit.standalone.result',results,[boot,demand]));
  }
}
const archive=join(directory,'decoder.json');
const decoderRecord=read(supplied&&existsSync(archive)?archive:'system/decoder.json');
const decoder=admit(decoderRecord);
import {reconcile,certify} from './observation-flow.mjs';
const captured=name=>read(join(directory,name+'.json'));
import {executionFlow,workerFlow} from './execution-flow.mjs';
import {lending} from './holds-flow.mjs';
import {realization as coordinates} from './coordinate-flow.mjs';
import {project,attest} from './publication-flow.mjs';
const projection=decoder.execution.equivalence?.substitutions.persistence
  ?project(kappa,decoder,captured('recording'),captured('continuation'),captured('planning')):null;
const preceding=name=>projection?structuredClone(projection[name]):captured(name);
const reduction=decoder.execution.equivalence?.substitutions.observation
  ?reconcile(kappa,decoder,preceding('recording'),preceding('continuation'),preceding('planning')):null;
const continuityPlan=decoder.execution.equivalence&&preceding('planning');
function applyRevision(receipt,plan,revision){
  // Reapply only those physical bindings changed by the latest
  // derivation to the independently recovered numerical substrate.
  // All older publication and placement inverses remain in force.
  if(revision){
    const {current,inventory,history}=revision;
    assert.deepEqual(current.witness.members.slice(revision.steps??1),receipt.witness.members);
    assert.equal(history.length,current.witness.platform.predecessors.length);
    assert.equal(current.modelKappa,receipt.modelKappa);
    assert.equal(current.root,receipt.root);
    // The latest edge can leave a reader untouched while an earlier
    // revision replaced it. Compose each certified edge in causal order.
    if(revision.readers){
      assert.equal(revision.readers.length,revision.steps-1);
      assert.deepEqual(revision.readers.at(-1),current.witness.platform.bindings);
      for(const bindings of revision.readers)for(const [path,[from,to]] of Object.entries(bindings)){
        assert.equal(receipt.artifacts[path],from);
        receipt.artifacts[path]=to;
      }
      for(const path of Object.keys(current.witness.platform.bindings))
        assert.equal(receipt.artifacts[path],current.artifacts[path]);
    }
    for(const key of ['platform','workloads',...(revision.steps?['protocol']:[])]){
      const path='.local/system/'+key+'.rs';
      assert.equal(inventory[key].address,current.artifacts[path]);
      assert.equal(plan.artifacts[key].address,receipt.artifacts[path]);
      plan.artifacts[key]=inventory[key];
      receipt.artifacts[path]=current.artifacts[path];
    }
    for(const key of ['members','normal','rule','platform','guard'])receipt.witness[key]=current.witness[key];
    receipt.continuation=current.continuation;
    receipt.surfaceId=current.surfaceId;
  }
}
const continuity=decoder.execution.equivalence&&physical('continuation');
if(projection?.revision)applyRevision(continuity,continuityPlan,projection.revision);
function physical(name){
  if(!reduction)return captured(name);
  return structuredClone(name==='recording'?reduction.programs:reduction.receipt);
}
if(decoder.execution.scalars) {
  assert.equal(decoder.execution.runtime.platform,platform);
  services.push(scalarFlow(bind,admitted,decoder,read(join(directory,'planning.json'))));
}
if(decoder.execution.streams) {
  assert.equal(decoder.execution.runtime.platform,platform);
  services.push(streamFlow(bind,admitted,decoder,read(join(directory,'planning.json'))));
}
if(decoder.execution.evolution){
  assert.equal(decoder.execution.runtime.platform,platform);
  services.push(evolutionFlow(bind,admitted,decoder,read(join(directory,'planning.json'))));
}
if(decoder.execution.residues){
  assert.equal(decoder.execution.runtime.platform,platform);
  const provider=admit(read('system/console.json'));
  assert.equal(decoder.execution.provider,provider.modelKappa);
  services.push(residueFlow(bind,admitted,decoder,provider,read(join(directory,'planning.json'))));
}
if(decoder.execution.equivalence){
  const packed=decoder.execution.equivalence.substitutions.alphabet;
  const alphabet=packed&&read(join(directory,'alphabet.json'));
  if(packed){
    assert.equal(alphabet.firmware,code.firmware);
    const host=read(join(directory,'host-alphabet.json'));
    assert.equal(host.decoder,alphabet.decoder);
    assert.match(host.firmware,/^[a-f0-9]{64}$/);
    const entries=target=>target.tables.map(({address,offset,...entry})=>{
      assert.ok(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(address)&&
        address>=0&&address%entry.alignment===0);
      return entry;
    });
    assert.deepEqual(entries(host),entries(alphabet));
    alphabet.host=host;
  }
  services.push(transferFlow(bind,hash,platformRecord.admission.prismModel,
    read('system/console.json').admission.prismModel,decoderRecord.admission.prismModel,
    continuityPlan,read(join(directory,'residues.json')),
    continuity,alphabet,projection?.revision));
}
if(decoder.execution.runtime?.lexical?.delivery){
  const {language}=await resolveProjection(harness);
  services.push(ingressFlow(bind,hash,kappa,decoder,language,
    readFileSync(join(directory,'partition.rs'),'utf8'),
    physical('continuation'),read(join(directory,'vocabulary.json')),
    readFileSync(join(directory,'delivery.log'))));
}
if(decoder.execution.equivalence?.substitutions.successors){
  const {plans}=await resolveProjection(harness);
  services.push(recordingFlow(bind,kappa,decoder,plans,physical('recording'),
    continuity));
}
if(decoder.execution.equivalence?.substitutions.scope){
  services.push(scopeFlow(bind,kappa,decoder,admit(read('system/console.json')).execution.workloads,
    decoder.execution.equivalence.substitutions.scope.observations?captured('continuation'):physical('continuation'),
    captured('planning'),readFileSync(join(directory,'workloads.rs'),'utf8'),captured('regions'),hash,
    decoder.execution.equivalence.substitutions.scope.observations&&captured('recording')['.local/system/machine.rs'],physical('continuation')));
}
if(decoder.execution.equivalence?.substitutions.walk){
  services.push(walkFlow(bind,kappa,decoder,physical('recording'),
    physical('continuation'),read(join(directory,'planning.json'))));
}
if(decoder.execution.equivalence?.substitutions.frontier){
  const {plans}=await resolveProjection(harness);
  services.push(frontierFlow(bind,kappa,decoder,plans,physical('recording'),
    physical('continuation')));
}
if(decoder.execution.equivalence?.substitutions.grants){
  const proof=grantFlow(bind,kappa,decoder,physical('recording'),
    physical('continuation'));
  const evidence=read(join(directory,'readiness.json'));
  const comparison=read(join(directory,'result.json'));
  assert.equal(comparison.decoder,decoder.modelKappa);
  assert.equal(evidence.decoder,decoder.modelKappa);
  const {peaks}=read(join(directory,'profiles.json'));
  const traces=[...Object.keys(evidence.execution),'split'];
  if('stream-reverse' in comparison)traces.push('stream-reverse/candidate');
  const machine=read(join(directory,'grant-machine.json'));
  assert.equal(machine.firmware,code.firmware);
  const rows=comparison.candidate.scoresPerReadout;
  const {readout,publication}=reduction
    ?certify(bind,decoder,reduction.delivery,captured('observation'),rows,proof,execution.extents,kappa)
    :{readout:rows*Float32Array.BYTES_PER_ELEMENT,publication:proof};
  const root=projection?attest(bind,publication,projection,captured('publication'),captured('device'),
    readFileSync(join(directory,'save.log'),'utf8'),kappa):publication;
  const quotient=bind('grant.quotient',{machine,peaks},[root]);
  const witnessed=[];
  for(const name of traces.sort()){
    const text=readFileSync(join(directory,name+'.log'),'utf8');
    const frames=disclosures(text,evidence.pageBytes,readout,peaks);
    witnessed.push(bind('grant.trace.'+name.replaceAll('/','.'),{name,frames,peaks,trace:kappa(Buffer.from(text))},[quotient]));
  }
  const rule=decoder.execution.equivalence.substitutions.coordinates;
  if(rule){
    const footprint=captured('footprint');
    assert.equal(footprint.firmware,code.firmware);
    assert.equal(footprint.decoder,decoder.modelKappa);
    const pages=footprint.checkpoint.pages;
    const relation=bind('coordinates.definition',{rule,pages,product:captured('planning').artifacts.coordinates},[root]);
    const custody=captured('custody');
    const hosts=['host','cpu-reverse/host'];
    const lease=decoder.execution.equivalence.substitutions.holds;
    const admittedWork=decoder.execution.equivalence.substitutions.execution
      ?executionFlow(bind,hash,decoder,captured('continuation'),captured('planning').artifacts,relation):relation;
    const comparisonWork=decoder.execution.equivalence.substitutions.execution
      ?bind('execution.workspace',captured('workspace'),[admittedWork]):admittedWork;
    const realization=decoder.execution.equivalence.substitutions.execution
      ?workerFlow(bind,decoder,comparison,captured('control-instructions'),captured('instructions'),comparisonWork):comparisonWork;
    const observe=lease&&lending(bind,lease,captured('continuation'),captured('planning').artifacts,realization);
    for(const name of [...traces,'save','refusal','custody-split','custody-declined',...hosts]){
      const text=readFileSync(join(directory,name+'.log'),'utf8');
      const columns=coordinates(text,rule.domain,pages,!hosts.includes(name));
      const evidence={name,columns,trace:kappa(Buffer.from(text))};
      if(name.startsWith('custody-')){
        const {coordinates:owners}=custody[name.slice('custody-'.length)];
        assert.deepEqual(owners.map(({address,bytes,count})=>({address,bytes,extent:count})),
          columns.filter(c=>c.bytes).map(({bound,...rest})=>rest));
        evidence.owners=owners;
      }
      const active=observe?observe(name,text,evidence.trace):relation;
      witnessed.push(bind('coordinates.'+name.replaceAll('/','.'),evidence,[active]));
    }
  }
  const transfer=read(join(directory,'transfer.json'));
  const [producer,reference,resumed]=transfer.evaluations;
  assert.equal(resumed.firmware,code.firmware);
  assert.equal(resumed.decoder,decoder.modelKappa);
  assert.equal(resumed.reused,producer.positions);
  assert.equal(resumed.positions,resumed.reused+resumed.added);
  for(const key of ['reused','added','positions','scores','scoreDigest','successorSha256','visible','token'])
    assert.deepEqual(resumed[key],reference[key]);
  assert.equal(transfer.refusal.ready,false);
  assert.equal(transfer.refusal.before,transfer.refusal.after);
  witnessed.push(bind('grant.restore',{receipt:hash(transfer),predecessor:transfer.predecessor},[proof]));
  const rejected=readFileSync(join(directory,'refusal.log'));
  const adjacent=readFileSync(join(directory,'adjacent.log'));
  const matrix=readFileSync(join(directory,'matrix.log'));
  const recovery=bind('grant.recovery',{firmware:code.firmware,
    refusal:kappa(rejected),adjacent:kappa(adjacent),matrix:kappa(matrix)},witnessed);
  const measured=['stream','stream-reverse'].flatMap(d=>['candidate','previous'].map(
    image=>kappa(readFileSync(join(directory,d,image+'.log')))));
  for(const d of ['','cpu-reverse'])for(const image of ['host','control'])
    measured.push(kappa(readFileSync(join(directory,d,image+'.log'))));
  services.push(bind('grant.comparison',{measured,report:kappa(readFileSync(join(directory,'admission.md')))},[recovery]));
}
import {verifySupport,verifyPlacement,priceHistory} from './support-flow.mjs';
if(decoder.execution.equivalence?.substitutions.cohort){
  let plan=verifySupport(bind,decoder,captured('continuation'),admitted);
  const totals=captured('support');
  const trace=readFileSync(join(directory,'board.log'),'utf8');
  const [,made,shared,,uses]=/^PARTIAL built_blocks (\d+) shared_blocks (\d+) terms (\d+) uses (\d+) /m.exec(trace);
  const placement=decoder.execution.equivalence.substitutions.algebra;
  if(placement){
    plan=verifyPlacement(bind,decoder,captured('continuation'),plan);
    const {formats,domain}=placement.contract;
    assert.deepEqual(Object.keys(totals.placement).map(Number).sort(),formats.toSorted());
    const count=name=>Object.values(totals.placement).reduce((n,x)=>n+x[name],0);
    assert.equal(+made,count('built'));
    assert.equal(+made + +shared,count('bindings'));
    assert(count('bindings')<=totals.bindings&&+shared<=totals.blocks);
    assert.equal(+uses,count('indexed')*domain.size);
    assert.equal(+uses+count('direct')*domain.size,totals.row_uses);
    const economy=captured('economy');
    const settled=[];
    const balances={};
    const accountPath=join(directory,'balances.json');
    const historical=supplied&&existsSync(archive)&&!existsSync(accountPath);
    for(const [name,file] of [['guest','board.log'],['native','economy.log']]){
      const bytes=readFileSync(join(directory,file)),text=bytes.toString('utf8');
      const accounts=economy[name];
      const rows=[...text.matchAll(/^COST_SCOPE (\S+) workers (\d+) frequency (\d+) direct (\d+) table (\d+) link (\d+) reused (\d+)$/gm)];
      assert.equal(rows.length,accounts.requests);
      assert.deepEqual(rows.map(r=>Number(r[7])),accounts.perRequest);
      assert.equal(accounts.perRequest.reduce((a,b)=>a+b),accounts.priorPriceDecisions);
      assert(accounts.priorPriceDecisions>0&&accounts.perRequest[0]===0);
      const [initial]=rows;
      assert.equal(initial[1],placement.scope.relation);
      assert(rows.every(row=>row.slice(1,7).every((x,i)=>x===initial[i+1])));
      const {physical,order,updates}=priceHistory(placement,captured('continuation').surfaceId,text);
      assert.equal(updates.length,accounts.requests);
      // Older sealed workflows committed only per-request sums. Replay
      // their original bytes after checking every underlying balance.
      if(historical){
        let previous=bind('finite.'+name+'.activation',{scope:initial.slice(1,7),trace:kappa(bytes)},[plan]);
        for(const [i,used] of accounts.perRequest.entries())
          previous=bind('finite.'+name+'.balance.'+i,{used,prior:i},[previous]);
        settled.push(previous);
        continue;
      }
      balances[name]={physical,order,updates};
      let previous=bind('finite.'+name+'.activation',{physical,order,trace:kappa(bytes)},[plan]);
      const owners=new Map();
      for(const [i,used] of accounts.perRequest.entries()){
        const changed=updates[i].map((step,j)=>{
          const dependencies=new Set([previous]);
          if(owners.has(step.subject))dependencies.add(owners.get(step.subject));
          const next=bind('finite.'+name+'.rate.'+i+'.'+j,step,[...dependencies]);
          owners.set(step.subject,next);
          return next;
        });
        previous=bind('finite.'+name+'.balance.'+i,{used,prior:i},[previous,...changed]);
      }
      settled.push(previous);
    }
    if(!historical){
      if(mode==='--issue'||mode==='--stage-plan')writeRecord(accountPath,balances);
      assert.deepEqual(captured('balances'),balances);
    }
    plan=bind('finite.continuity',economy,settled);
  }else{
    assert.equal(+made + +shared,totals.bindings);
    assert.equal(+shared,totals.blocks);
    assert.equal(+uses,totals.row_uses);
  }
  assert(totals.up_reusing_gate>0&&totals.up_reusing_gate<=totals.up_reads);
  services.push(bind('support.observed',totals,[plan]));
}
if(decoder.execution.equivalence?.substitutions.products){
  services.push(productFlow(bind,kappa,decoder,physical('recording'),
    physical('continuation')));
}
if(decoder.execution.equivalence?.substitutions.ancestry){
  services.push(ancestryFlow(bind,kappa,decoder,physical('recording'),
    physical('continuation')));
}
if(decoder.execution.equivalence?.substitutions.residency){
  services.push(storeFlow(bind,kappa,decoder,physical('recording'),
    physical('continuation')));
}
if(decoder.execution.equivalence?.substitutions.fold){
  services.push(foldFlow(bind,kappa,decoder,read(join(directory,'planning.json')),
    physical('continuation'),readFileSync(join(directory,'fold.rs'),'utf8')));
}
const decoderModel=decoderRecord.admission.prismModel;
const acquisition=decoderModel.facets.desiredState.acquisition;
if(acquisition){
  const {domain,coordinates,observation,reduction,placement,validity,effects}=acquisition;
  const basis=bind('cover.scope',{domain,coordinates,model:decoder.modelKappa,
    implementation:decoder.execution.implementation},[admitted]);
  const schedule=bind('cover.partition',placement,[basis]);
  const leaf=bind('cover.leaf',observation,[basis]);
  const failure=bind('cover.reduction',reduction,[leaf]);
  let state=basis;
  const deps=new Map([['acquire',[schedule]],['freeze',[]],['observe',[leaf,schedule]],
    ['join',[failure]],['publish',[]]]);
  let port='authenticated directory';
  for(const [effect,input,output] of effects){
    assert.equal(input,port);
    assert.ok(deps.has(effect));
    state=bind('cover.'+effect,{effect,input,output},[state,...deps.get(effect)]);
    deps.delete(effect);
    port=output;
  }
  assert.equal(port,'verified projection');
  assert.equal(deps.size,0);
  services.push(bind('cover.grant',{validity,firmware:code.firmware},[state,basis]));
}
if(projection){
  const inventory=captured('completion');
  assert.equal(inventory.programs.provider.image,code.firmware);
  if(decoder.execution.equivalence.substitutions.ownership){
    assert.deepEqual(inventory.summary.package,captured('launcher'));
    assert.deepEqual(inventory.summary.directory,captured('directory'));
  }
  const {boundary,artifacts}=physicalFrame(inventory,platform);
  const scope=bind('completeness.scope',{boundary,summary:inventory.summary},[admitted]);
  const images=Object.entries(inventory.programs).sort(([a],[b])=>a.localeCompare(b));
  const witnesses=images.map(([program,owner],i)=>{
    const projection=artifacts.find(x=>x.workload===program);
    assert.equal(projection.image,owner.image);
    return bind('completeness.image.'+i,{program,owner,projection},[scope]);
  });
  const archived=supplied&&existsSync(archive);
  const manifest=archived?captured('checker'):Object.fromEntries([
    'tests/indirect.py','tests/record_observer.py','tests/observer.rs','tests/test_indirect.py','tests/joined.py','tests/partition.py',
    'system/dispatch.mjs','tests/joined.mjs','tests/joined-flow.mjs','tests/Joined.lean','checks/joined-axioms.log',
    'system/workloads.mjs','system/scope.mjs','system/walk.mjs','system/equivalence.mjs',
    'tests/equivalence-flow.mjs','tests/scope-flow.mjs','tests/producer-closure.mjs','tests/observations.mjs','tests/scope.mjs',
    'system/execution.mjs','system/traversal.mjs','src/projection.rs','tests/execution-flow.mjs','tests/execution.mjs','tests/test_execution.py','tests/series.py','tests/row-delivery.rs',
    'tests/execution-allocation.mjs','tests/execution-allocation.rs',
    'tests/Execution.lean','checks/execution-axioms.log',
    'system/holds.mjs','src/resident.rs','tests/holds-flow.mjs','tests/holds-wasm.mjs','tests/holds.rs','tests/holds.sh',
    'tests/Holds.lean','checks/holds-axioms.log',
    'system/coordinates.mjs','src/arena.rs','tests/coordinate-flow.mjs','tests/publication-flow.mjs','tests/support-flow.mjs',
    'system/cohort.mjs','system/algebra.mjs','../../prism/obligations/finite.mjs','system/resolution.mjs','tests/cohort.mjs','tests/cohort.rs','tests/exact.rs','tests/Support.lean','checks/support-axioms.log',
    'tests/continuity.py','tests/economy.py','tests/support_report.py','tests/registers.py','../../prism/obligations/support.mjs',
    'tests/context.sh','tests/extend.py','tests/grant_receipt.py','tests/guard.mjs','tests/issue.mjs',
    'tests/native_libraries.py','tests/run.py','tests/partials.py','tests/signed_overlap.py',
    'checks/boundary.json','tests/boundary.py','tests/origins.py',
    'tests/coordinates.rs','tests/test_custody.py','tests/Coordinates.lean','checks/coordinate-axioms.log','tests/transfer.py',
    'tests/extent_probe.rs','tests/extent_trace.py','tests/extent_replay.py','tests/custody.mjs',
    'tests/rank-oracle.rs','tests/mapping.rs','tests/test_readiness.py',
    'tests/directory.py','tests/launcher.py','system/package.mjs','system/upgrade.py',
    'tests/Families.lean','checks/families-axioms.log','tests/families.py',
    'tests/arithmetic_proof.py','tests/proof_kernel.py','tests/reduction.lean.in','tests/Magnitude.lean',
    'tests/ProofClosure.lean','tests/proof_plan.py','tests/proof-plan.mjs','tests/check-terms.mjs',
    'tests/register_laws.py','tests/test_register_laws.py','tests/test-specialization.mjs',
    'tests/trace_laws.py','tests/trace_terms.py','tests/Trace.lean','tests/conditions.py','tests/trace_import.py',
    'tests/transition.py','tests/trace_program.py','tests/test_trace_program.py','tests/reply_flow.py',
    'tests/provider_authority.py','tests/provider-authority.mjs',
    'tests/test_proof_plan.py','../../prism/obligations/resolution.mjs','../../prism/obligations/observation.mjs',
    'tests/magnitude.mjs','tests/linked_proofs.py','tests/strict.sh','tests/test_proof_families.py','lean-toolchain',
    'tests/import_sail.py','tests/retirements.json','tests/retirement.py','tests/translation.py','tests/test_contexts.py',
    'system/protocol.mjs','tests/completion.py','tests/finite_machine.py','tests/test_finite.py','tests/test_finite.mjs','tests/test_linked_function.py','tests/contract.mjs','tests/obligations.mjs','tests/integer.py','tests/test_completion.py',
    'system/build.sh','system/construct.py','system/closure.py','tests/physical-frame.mjs','tests/test_physical_frame.mjs','tests/test_emission.py','tests/test_incidence.py',
    'tests/check_emitted.py','system/encoding.py','system/coordinates.py','tests/objects.py','tests/effects.py','system/assemble.py','tests/replay-effects.mjs','tests/relink.py','tests/rebuild.sh','tests/programs.py',
    'tests/Transfers.lean','checks/transfers-axioms.log','tests/transfer_law.py','tests/test_transfer_law.py','tests/authority.py','tests/demand.py','tests/test_demand.py','tests/obligation_report.py','tests/compare.sh',
    'tests/control.py','tests/instructions.py','tests/antecedents.py','tests/test_antecedents.py'
  ].map(path=>[path,kappa(readFileSync(path))]));
  if(mode==='--issue'||mode==='--stage-plan')writeRecord(join(directory,'checker.json'),manifest);
  if(!archived&&existsSync(join(directory,'checker.json')))assert.deepEqual(captured('checker'),manifest);
  const checker=bind('completeness.rules',manifest,[scope]);
  if(Object.hasOwn(manifest,'system/encoding.py')){
    const evidence=captured('construction');
    assert.deepEqual(Object.keys(evidence).sort(),images.map(([,p])=>p.image).sort());
    for(const [i,[,owner]] of images.entries()){
      const recipe=evidence[owner.image];
      assert.equal(recipe.words,owner.regions.reduce((sum,r)=>sum+r.words,0));
      assert(recipe.absentReads<=recipe.reads&&recipe.destructive<=recipe.reads);
      witnesses.push(bind('completeness.construction.'+i,recipe,[checker,witnesses[i]]));
    }
  }
  if(execution.dispatch)services.push(joinedFlow(bind,execution,inventory,captured('indirect'),
    captured('continuation'),captured('planning'),[checker,...witnesses]));
  const {counts,schemas,incidence}=inventory.summary;
  assert.deepEqual(Object.keys(schemas).sort(),Object.keys(incidence).sort());
  // A requirement can itself be conditional. Separate the required facts
  // from the resolution phase so a cyclic input cannot issue its own proof.
  const kinds=Object.keys(counts).sort();
  const domains=new Map(kinds.map((kind,i)=>[kind,
    bind('completeness.requirement.'+i,{kind,counts:counts[kind]},[scope])]));
  const rules=Object.keys(schemas).sort().map((judgment,i)=>{
    const inputs=incidence[judgment];
    assert.deepEqual(inputs,[...new Set(inputs)].sort());
    const requires=[...new Set([judgment,...inputs])].map(kind=>{
      assert(domains.has(kind),'unresolved proof domain');
      return domains.get(kind);
    });
    return bind('completeness.family.'+i,{judgment,inputs,uses:schemas[judgment]},
      [checker,...witnesses,...requires]);
  });
  const difference=bind('completeness.difference',inventory.summary.missing,
    [checker,...witnesses,...domains.values(),...rules]);
  services.push(difference);
  if(Object.hasOwn(manifest,'tests/register_laws.py')){
    const program=inventory.summary.resolution;
    const {required,established,open}=Object.values(counts).reduce((acc,row)=>({
      required:acc.required+row.required,established:acc.established+row.established,open:acc.open+row.open
    }),{required:0,established:0,open:0});
    assert.deepEqual([program.required,program.established,program.open],[required,established,open]);
    assert.equal(required,established+open);
    assert(program.known<=established&&program.gates<=program.conjunctions);
    const entries=images.map(([name,owner],i)=>{
      const mapped=new Map(owner.registers.map(([pc,body,terms])=>[pc,{body,terms}]));
      assert.equal(mapped.size,owner.registers.length);
      assert.deepEqual([...new Set(owner.updates)].sort((a,b)=>a-b),owner.updates);
      const updates=owner.updates.map(pc=>{
        const region=owner.regions.find(r=>r.start===pc);
        const record=mapped.get(pc);
        assert.equal(record.body.length,region.words*8);
        assert.equal(record.terms.length,region.words);
        assert.notEqual(pc,owner.finite.entry);
        return {pc,record,region};
      });
      return bind('completeness.updates.'+i,{name,updates},[checker,witnesses[i]]);
    });
    const updates=images.reduce((n,[,b])=>n+b.updates.length,0);
    if(Object.hasOwn(manifest,'tests/trace_program.py')){
      let refined=0,closed=0,paths=0;
      const linked=captured('linked-proofs');
      const authority=captured('authority');
      assert.equal(authority.open,captured('arithmetic').outstanding);
      assert.deepEqual(Object.keys(authority.owners).sort(),images.map(([name])=>name).sort());
      const settled=[];
      for(const [i,[name,b]] of images.entries()){
        const t=b.trace;
        assert.equal(t.image,b.image);
        const admitted=new Set(t.applications.map(([pc])=>pc));
        const pending=t.residual.regions.map(([pc])=>pc);
        assert.equal(admitted.size,t.applications.length);
        assert.equal(admitted.size,t.complete);
        assert.deepEqual([...admitted,...pending].sort((x,y)=>x-y),b.regions.map(r=>r.start));
        assert.deepEqual(t.paths.map(p=>p.caller),linked.images[name].callers);
        const replies=linked.images[name].replies;
        assert.deepEqual(replies.map(([pc])=>pc),t.paths.map(p=>p.caller.site));
        for(const [,yes,no] of replies){
          assert.equal(no.handoff,false);
          assert.equal(no.lookups.length,1);
          assert(no.stores.every(s=>!s[4]));
          assert(yes.lookups.length>0);
        }
        assert.equal(t.instructions+t.residual.words,b.regions.reduce((n,r)=>n+r.words,0));
        assert.equal(t.instructions,t.schemas.reduce((n,[,,uses])=>n+uses,0));
        assert.equal(t.residual.words,t.residual.families.reduce((n,[,,uses])=>n+uses,0));
        refined+=new Set([...admitted,b.finite.entry,...b.updates]).size;
        closed+=t.applications.filter(([,,,frame])=>frame!==null).length;
        paths+=t.paths.length;
        entries.push(bind('completeness.trace.'+i,{name,trace:t},[checker,witnesses[i],entries[i]]));
        const owner=authority.owners[name],facts=linked.images[name];
        assert.deepEqual(owner.uses,facts.lifetime.uses);
        assert.equal(owner.sites,t.paths.length);
        const active=bind('authority.activation.'+i,[owner.physical,facts.launches,t.reads],
          [checker,witnesses[i],entries.at(-1)]);
        const effects=bind('authority.effects.'+i,[owner.dependencies,facts.initial,facts.replies],
          [active,difference]);
        settled.push(bind('authority.settlement.'+i,[owner.settlement,facts.lifetime],[effects]));
      }
      services.push(bind('authority.provider',authority,[...settled,difference]));
      assert.equal(counts['instruction refinement'].established,refined);
      assert.equal(counts['resource and settlement'].established,closed);
      assert.equal(counts['state continuity'].required,paths);
      assert.equal(counts['finite backing lifetime'].required,images.length);
    }else assert.equal(counts['instruction refinement'].established,counts['finite image'].established+updates);
    services.push(bind('completeness.constructor',program,[...entries,difference]));
  }
  if(Object.hasOwn(manifest,'tests/linked_proofs.py')){
    const arithmetic=captured('arithmetic'),linked=captured('linked-proofs');
    for(const proof of [arithmetic,linked]){
      assert.equal(proof.scope,inventory.summary.scope);
      assert.equal(proof.baseline,inventory.summary.missing);
    }
    assert.deepEqual(Object.keys(linked.images).sort(),images.map(([name])=>name).sort());
    const sites=images.map(([name,image],i)=>{
      const facts=linked.images[name];
      assert.equal(facts.image,image.image);
      assert.equal(facts.entry,image.finite.entry);
      return bind('completeness.linked.'+i,{name,facts},[checker,witnesses[i],difference]);
    });
    const math=bind('completeness.admitted',arithmetic.certificate,[checker,difference]);
    const counts=Object.values(inventory.summary.counts);
    assert.equal(arithmetic.outstanding,counts.reduce((n,k)=>n+k.open,0)+arithmetic.introduced.length);
    const applications=bind('completeness.applications',{arithmetic,partitions:linked.partitions},[math,...sites]);
    services.push(applications);
    if(Object.hasOwn(manifest,'tests/proof_plan.py')){
      const proof=arithmetic.program;
      assert.equal(proof.required,proof.established+proof.open);
      assert.equal(proof.open,proof.leaves+proof.conditional+proof.unranked);
      assert.equal(proof.open,arithmetic.outstanding);
      assert.equal(proof.difference,arithmetic.difference);
      assert(proof.gates<=proof.conjunctions&&proof.supports<=proof.conditional);
      const theorem=bind('completeness.specialization',[proof.kernel,proof.theorem],[checker]);
      services.push(bind('completeness.resolution',proof,[applications,theorem,difference]));
    }
  }
}
bind('sealed',{firmware:code.firmware,processor:hash(code.processor),outside:hash(code.outside)},services);
const plan=Object.freeze({action:'create',initialCredits:steps.filter(s=>!s.requires.length).length,steps:Object.freeze(steps)});
// Inspect the entire public request before any transport. Local bindings
// can contain programs and measurements. Only their addresses, operation
// names and predecessor names are part of the Console dependency plan.
const priorIds=new Set();
let edges=0;
for(const step of plan.steps){
  assert.deepEqual(Object.keys(step).sort(),['id','payloadKappa','requires']);
  assert.equal(typeof step.id,'string');
  assert.match(step.id,/^[A-Za-z0-9_.-]+$/);
  assert.equal(typeof step.payloadKappa,'string');
  assert.match(step.payloadKappa,/^blake3:[0-9a-f]{64}$/);
  assert.ok(step.requires.every(id=>priorIds.has(id)));
  edges+=step.requires.length;
  priorIds.add(step.id);
}
if(mode==='--plan'||mode==='--stage-plan'){
  // A parent process can consume a plan larger than the pipe buffer.
  await new Promise((done,fail)=>process.stdout.write(JSON.stringify(plan)+'\n',err=>err?fail(err):done()));
  process.exit(0);
}
if(mode==='--audit'){
  console.log(JSON.stringify({operations:plan.steps.length,edges,outputs:services.length,
    bytes:Buffer.byteLength(JSON.stringify(plan)),address:hash(plan)}));
  process.exit(0);
}
const path=join(directory,'physical-flow.json');
if(mode==='--issue') {
  // A transport interruption cannot change the logical plan. Resume only
  // identical submissions, including the sealed cross-partition edges.
  // Never cache a verifier response. Every resumed receipt must pass the
  // issuer again and the independent local graph reconstruction.
  const scratch=resolve('.local/issuance');
  mkdirSync(scratch,{recursive:true});
  const submitted=new Set();
  const record=await issue(plan,async(name,args)=>{
    if(name!=='prism_flow_run')return consoleCall(name,args);
    const key=hash({name,args});
    const file=join(scratch,key.slice('blake3:'.length)+'.json');
    submitted.add(file);
    if(existsSync(file)){
      const {request,checkpoint}=read(file);
      assert.equal(key,request);
      assert(!checkpoint.refused&&checkpoint.checkpointKappa);
      return checkpoint;
    }
    const checkpoint=await consoleCall(name,args);
    if(!checkpoint.refused)writeRecord(file,{request:key,checkpoint});
    return checkpoint;
  });
  writeFileSync(path,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
  for(const file of submitted)if(existsSync(file))unlinkSync(file);
}
assert.ok(existsSync(path),'Missing Console physical workflow receipt at '+path+
  '. Inspect the local plan with --audit. Release verification requires the issuer receipt.');
const record=read(path);
const verifyPlan=prepareCheck(record);
const seal=verifyPlan(plan);
assert.equal(reconstruct(plan,record,hash),seal);
if(decoder.execution.equivalence?.substitutions.grants){
  const {custody}=await import('./custody.mjs');
  await custody({directory,mode,seal,firmware:code.firmware,platform,kappa,hash,issue,prepareCheck,consoleCall});
  if(mode==='--custody-plan')process.exit(0);
}
if(mode==='--verify')for(const {checkpoint} of [...(record.prior??[]),record]){
  const result=await consoleCall('prism_flow_verify',{flowRun:checkpoint});
  assert.equal(result.verified,true);
  assert.deepEqual(result.contradictions,[]);
}
// Each edit owns exactly one changed binding. Keep all other vertices
// and arcs immutable, and send the full resulting graph through check.
function refuse(i,change){
  const candidate={...steps.at(i),...change};
  const edited={...plan,steps:steps.with(i,candidate)};
  assert.throws(()=>verifyPlan(edited),{code:'ERR_ASSERTION'});
}
refuse(-1,{requires:steps.at(-1).requires.slice(0,-1)});
refuse(-1,{payloadKappa:hash({platform})});
let count=0,swaps=0;
for(const [i,step] of steps.entries()){
  refuse(i,{payloadKappa:hash({platform,unbound:step.id})});
  count++;
  // Adjacent transpositions generate every permutation. An imported
  // edge may straddle a local one even when both subsequences agree.
  for(let k=1;k<step.requires.length;k++){
    const a=step.requires[k-1],b=step.requires[k];
    if(a===b)continue;
    refuse(i,{requires:step.requires.toSpliced(k-1,2,b,a)});
    swaps++;
  }
  for(const k of step.requires.keys()){
    refuse(i,{requires:step.requires.toSpliced(k,1)});
    count++;
  }
}
console.log('Refused',count,'workflow substitutions and dependency omissions');
console.log('Refused',swaps,'adjacent dependency transpositions');
console.log('Verified',steps.length,'physical relationships and',services.length,'outputs at',seal);
