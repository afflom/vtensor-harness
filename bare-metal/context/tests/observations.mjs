// Independent workflow projection from the admitted postconditions. Bind
// each occurrence to its owning ABI and the exact checked ELF function.
// Two consumers of the same law need separate dynamic synchronization.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {runtimeCompiler} from '../system/contract.mjs';
const harness=resolve(process.env.HARNESS||'../..');
const {issue,check,consoleCall}=await import(join(harness,'tools/qualify-flows.mjs'));
const {canonicalJson}=await import(join(harness,'node_modules/prism-code/src/archive.mjs'));
const {admit,kappa}=await runtimeCompiler(harness);
const hash=x=>kappa(Buffer.from(canonicalJson(x)));
const read=name=>JSON.parse(readFileSync(name));
const [directory,mode]=process.argv.slice(2);
assert.ok(directory&&[undefined,'--issue','--verify','--input'].includes(mode));
const board=admit(read(mode==='--input'?0:'system/board.json'));
const {modelKappa:platform,execution}=board;
const {observations:{facts,demands},irq}=execution;
const code=read(join(directory,'processor.json'));
const {functions}=code.processor;
const steps=[];
function bind(id,value,requires) {
  assert.ok(!steps.some(s=>s.id===id));
  steps.push({id,requires,payloadKappa:hash({platform,value})});
  return id;
}
// One board admission authorizes every dependent observation. Only after
// that barrier can per-owner effects and indexed routes be resolved.
const admitted=bind('platform',{platform,implementation:execution.implementation},[]);
const services=[],used=new Set();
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
bind('sealed',{firmware:code.firmware,processor:hash(code.processor),outside:hash(code.outside)},services);
const plan={action:'create',initialCredits:steps.filter(s=>!s.requires.length).length,steps};
const path=join(directory,'physical-flow.json');
if(mode==='--issue') {
  const record=await issue(plan);
  writeFileSync(path,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
}
const record=read(path);
const seal=check(plan,record);
if(mode==='--verify')for(const {checkpoint} of [...(record.prior??[]),record]){
  const result=await consoleCall('prism_flow_verify',{flowRun:checkpoint});
  assert.equal(result.verified,true);
  assert.deepEqual(result.contradictions,[]);
}
const changed=structuredClone(plan);
changed.steps.at(-1).requires.pop();
assert.throws(()=>check(changed,record));
const altered=structuredClone(plan);
altered.steps.at(-1).payloadKappa=hash({platform});
assert.throws(()=>check(altered,record));
console.log('Verified',steps.length,'physical relationships and',services.length,'outputs at',seal);
