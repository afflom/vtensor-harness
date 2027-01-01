// Reseal both copies of a falsified claim. The independent reader must
// reconstruct the relation, even if the candidate digests agree.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {executionFlow,workerFlow} from './execution-flow.mjs';
import {runtimeCompiler} from '../system/contract.mjs';
const root=resolve(process.env.HARNESS||'../..');
const {identity}=await import(resolve(root,'src/prism/intent.mjs'));
const {admit}=await runtimeCompiler(root);
const read=p=>JSON.parse(readFileSync(p));
const decoder=admit(read('system/decoder.json'));
const match=readdirSync('checks').map(p=>'checks/'+p+'/')
  .filter(p=>existsSync(p+'result.json')&&read(p+'result.json').decoder===decoder.modelKappa);
assert.equal(match.length,1);
const load=name=>read(match[0]+name+'.json');
if(process.argv[2])assert.deepEqual(read(process.argv[2]),load('workspace'));
const receipt=load('continuation'),inventory=load('planning').artifacts;
function reconstruct(candidate,copy){
  const seen=new Set(['origin']);
  function bind(key,value,requires){
    assert(!seen.has(key)&&requires.every(k=>seen.has(k)));
    seen.add(key);
    return key;
  }
  return executionFlow(bind,identity,candidate,copy,inventory,'origin');
}
assert.equal(reconstruct(decoder,receipt),'execution.join');
const edits=[
  d=>d.region.body.body.join.pop(),
  d=>d.region.body.release=d.region.release,
  d=>d.plan.partition.pop(),
  d=>d.plan.carriers[0].ordered=[],
  d=>d.plan.operands[0].sharedOver=[],
  d=>d.plan.scopes[0].drain=[],
  d=>d.plan.lifetimes[0].last++,
  d=>d.graph.schedule[0].steps.reverse(),
  d=>d.graph.release.reverse(),
  d=>d.graph.reads.pop(),
  d=>d.graph.steps.find(s=>s.op==='advance').args.reverse(),
  d=>d.graph.steps.find(s=>s.op==='finish').law=d.graph.intent,
  d=>d.graph.ports[0].mode='state',
  d=>d.graph.roots[0].write.reverse(),
  d=>d.graph.intent=d.kernel
];
for(const edit of edits){
  const candidate=structuredClone(decoder),copy=structuredClone(receipt);
  const rule=candidate.execution.equivalence.substitutions.execution;
  edit(rule.domain);
  rule.domain.plan.program=identity(rule.domain.graph);
  copy.witness.execution=structuredClone(rule);
  assert.throws(()=>reconstruct(candidate,copy),{code:'ERR_ASSERTION'},String(edit));
}
const comparison=load('result'),control=load('control-instructions'),current=load('instructions');
const verify=report=>workerFlow(k=>k,decoder,comparison,control,report,'execution.join');
assert.equal(verify(current),'execution.link');
const corrupt=[
  report=>report.workers.pop(),
  report=>report.workers.push(report.workers[0]),
  report=>report.workers[0].calls.undeclared=1,
  report=>report.firmware=control.firmware
];
for(const edit of corrupt){
  const report=structuredClone(current);
  edit(report);
  assert.throws(()=>verify(report),{code:'ERR_ASSERTION'});
}
console.log('Refused',edits.length,'resealed graph substitutions and',corrupt.length,'altered worker claims');
