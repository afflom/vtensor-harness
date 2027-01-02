// Development gate. Both targets must replay their own accepted artifacts
// before the shared proof compiler may factor any common dependencies.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import pins from '../../bare-metal/context/checks/provider.json' with {type:'json'};
import {bindGuest,browserDecision,checkpointKappa} from '../../src/prism/admission.mjs';
import {facetBits} from '../../src/prism/simd.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {operation,platform} from '../../prism/obligations/platform.mjs';
import {current} from '../continuous/check-site.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import harness from '../../prism/harness-model.json' with {type:'json'};
import artifact from '../../prism/emission.json' with {type:'json'};
import board from '../../bare-metal/context/system/board.json' with {type:'json'};
import previous from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import catalog from '../../prism/platform/standards.json' with {type:'json'};

export function standards(witness){
  assert.equal(witness.type,'uor.standards-conformance-witness.v1');
  assert.equal(witness.allPassed,true);
  assert.equal(witness.conformanceLevel,'full');
  assert.equal(witness.failedChecks,0);
  assert.deepEqual(witness.contradictions,[]);
  assert.match(witness.kernelSha256,/^[a-f0-9]{64}$/);
  const records=new Map();
  let negatives=0;
  for(const entry of witness.verifications){
    assert(entry.standardId&&!records.has(entry.standardId));
    assert.equal(entry.conformance,witness.conformanceLevel);
    assert.equal(entry.failedChecks,0);
    for(const n of [entry.negativeChecks,entry.passedChecks])assert(Number.isSafeInteger(n)&&n>0);
    negatives+=entry.negativeChecks;
    records.set(entry.standardId,identity(entry));
  }
  assert.equal(negatives,witness.negativeChecksTotal);
  assert.equal(records.size,witness.catalogCount);
  assert.equal(records.size,witness.verifiedCount);
  return records;
}
export function project(model,emission,api,guest,implementation,records){
  const {health,standardsProfile:profile}=model.facets;
  assert.equal(emission.admissionKernelVersion,catalog.admissionKernelVersion);
  assert.equal(emission.modelKappa,model.modelKappa);
  assert.deepEqual(Object.keys(model.facets).sort(),Object.keys(facetBits).sort());
  const requirements=profile.referencedStandards.toSorted();
  assert.deepEqual(profile.standards.toSorted(),requirements);
  assert(requirements.length&&new Set(requirements).size===requirements.length);
  for(const key of requirements)assert(records.has(key),'Unknown standard '+key);
  const {selector,requiredMask,accepted,denied}=health.facetAdmission;
  const masks=Object.values(facetBits).reduce((ms,bit)=>ms.concat(ms.map(m=>m|bit)),[0]);
  assert.equal(new Set(masks).size,masks.length);
  assert.equal(masks.at(-1),requiredMask);
  for(const mask of masks)assert.equal(guest.kappa_eval(selector,mask),mask===requiredMask?accepted:denied);
  return {model:model.modelKappa,api:api.uri,implementation,emission:emission.blake3,
    kernel:catalog.kernelSha256,requirements,specification:emission.specVersion,masks:masks.length};
}

// These are differential tests of the policy, never evidence that a
// running tab possesses a capability. No user inputs enter the compiler.
export function vectors(){
  const api=harness.facets.api.browser,grants=harness.facets.authorization.browserGrants;
  const results={};
  for(const name of api.operations){
    const rule=operation(harness.modelKappa,api,name);
    const inputs=[...rule.leaves.keys()];
    const blank=rule.resolve({});
    assert.deepEqual(blank.checks,inputs);
    const positive=Object.fromEntries(inputs.map(key=>[key,true]));
    assert(rule.resolve(positive).established);
    assert.equal(rule.resolve(positive).evaluated,0);
    const denied=browserDecision(name,{});
    const needed=denied.failures.flatMap(f=>f.missing);
    assert(!denied.allowed);
    const permits=grants.filter(g=>g.resource===name);
    assert(permits.length);
    let vectors=0;
    for(const grant of permits){
      const request={...positive,explicitRequest:grant.subject==='humanStakeholder'};
      assert(browserDecision(name,request).allowed);
      for(const key of inputs){
        const absent={...positive,[key]:false};
        const cells=rule.resolve(absent);
        assert(!cells.established);
        assert.deepEqual(cells.checks,[key]);
        const missing=api.contracts.filter(c=>[...(c.all??[]),...(c.on?.[name]??[])].includes(key)).map(c=>c.facet);
        assert.deepEqual(cells.blocked,missing);
        // Facts from the bound guest cannot be overridden by the caller.
        // The operation grant itself depends on the subject and operation.
        for(const value of [false,undefined]){
          const probe={...request};
          if(value===undefined)delete probe[key];else probe[key]=value;
          const decision=browserDecision(name,probe);
          if(key!=='operationGrant')assert.equal(decision.allowed,!needed.includes(key),name+' '+key);
          else assert(decision.allowed);
          vectors++;
        }
      }
    }
    const withdrawn=rule.resolve({});assert.deepEqual(withdrawn,{...blank,evaluated:withdrawn.evaluated});
    results[name]={checks:inputs.length,facets:rule.facets.size,missingOnEmpty:needed,withdrawals:vectors};
  }
  return results;
}

export async function admitBoard(input=board){
  const root=resolve('.');
  const saved=process.env.HARNESS;
  let compiler;
  try{
    process.env.HARNESS=root;
    compiler=await import('../../bare-metal/context/system/contract.mjs');
  }finally{
    if(saved===undefined)delete process.env.HARNESS;else process.env.HARNESS=saved;
  }
  const runtime=await compiler.runtimeCompiler(root);
  const accepted=runtime.admit(input);
  const {surface,admission:{prismModel:model}}=input;
  const guest=new WebAssembly.Instance(new WebAssembly.Module(Buffer.from(surface.bodyBase64,'base64'))).exports;
  assert.equal(accepted.modelKappa,model.modelKappa);
  return project(model,surface,model.facets.api,guest,identity(accepted.execution),standards(catalog));
}

export async function compile(){
  const records=standards(catalog);
  const guest=bindGuest(harness,artifact);
  const site=current();
  const [[path,digest],...more]=Object.entries(site).filter(([p])=>p.endsWith('.wasm'));
  assert.equal(more.length,0);
  assert.equal(digest,previous.wasmSha256);
  const worker=publishedWorker();
  assert.equal(worker,previous.worker.workerSha256);
  const module=new WebAssembly.Module(readFileSync(path));
  const image={worker,digest,imports:identity(WebAssembly.Module.imports(module)),exports:identity(WebAssembly.Module.exports(module)),site:identity(site)};
  const browser=project(harness,artifact.wasm,harness.facets.api.browser,guest,identity(image),records);
  assert.equal(createHash('sha256').update(readFileSync('bare-metal/context/system/board.json')).digest('hex'),pins.platformRecord);
  const processor=await admitBoard();
  assert.equal(processor.model,pins.platform);
  const targets=[browser,processor];
  const {rules,outputs,standards:shared,resolve:prove}=platform(targets,records);
  const facts=new Map();
  for(const t of targets){
    const row=outputs.get(t.api);
    facts.set(row.modelInput,identity([t.model,t.emission]));
    for(const id of t.requirements)facts.set(shared.get(identity([t.kernel,id])),records.get(id));
  }
  const admitted=prove(facts).plan;
  for(const r of outputs.values())assert(!admitted.residual.includes(r.contract)&&admitted.residual.includes(r.target));
  // Only the linked browser artifacts were examined. Never grant physical
  // ARM execution from a board admission, even when both profiles agree.
  const b=outputs.get(browser.api),a=outputs.get(processor.api);
  facts.set(b.linkedInput,browser.implementation);
  const linked=prove(facts);
  assert(!linked.plan.residual.includes(b.target)&&linked.plan.residual.includes(a.target));
  assert.equal(prove(facts).evaluated,0);
  facts.delete(b.linkedInput);
  const withdrawn=prove(facts);
  assert.deepEqual(withdrawn.plan,admitted);
  return {targets,image,checkpointKappa,catalog:identity(catalog),profile:identity(rules),sharedStandards:
    browser.requirements.filter(s=>processor.requirements.includes(s)),claims:rules.length,
    linked:{term:linked.plan.terms[b.target],evaluated:linked.evaluated,unresolved:linked.plan.residual.map(i=>rules[i].claim)},
    withdrawn:withdrawn.evaluated,operations:vectors()};
}
if(import.meta.main)console.log(JSON.stringify(await compile(),null,2));
