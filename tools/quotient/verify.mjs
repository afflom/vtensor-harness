import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {verifyRun} from '../interleave/observe.mjs';
import {disclosure} from './support.mjs';
import {derive,arithmetic,names} from './lower.mjs';
import parent from '../../prism/settle/lifecycle.json' with {type:'json'};
import selection from '../../prism/port-source/selection.json' with {type:'json'};
import authority from '../../prism/port-source/equivalence.json' with {type:'json'};
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const digest=/^blake3:[0-9a-f]{64}$/;

export function reconcile(run,domain){
  verifyRun(run,parent.runs.prefill);
  assert.equal(run.operands,parent.runs.prefill.operands);
  assert.equal(run.usage.cached,0);
  assert.match(run.module,/^[0-9a-f]{64}$/);
  assert.notEqual(run.module,parent.wasmSha256);
  const {support:s,pins:p}=run;
  assert.deepEqual(Object.keys(s).sort(),[...names].sort());
  for(const n of Object.values(s))assert(Number.isSafeInteger(n)&&n>=0);
  for(const name of ['transportProducts','transportColumns','routeMacs','routeCoefficients'])
    assert.equal(p[name],parent.runs.prefill.pins[name],name);
  assert.equal(s.columns,p.transportColumns);
  assert.equal(s.terms,p.routeMacs);
  assert.equal(s.experts,p.transportProducts);
  assert.equal(s.blocks*domain.width,s.terms);
  assert.equal(s.checkedRows,s.rows);
  assert(s.projections>0&&s.projections<=s.experts&&s.experts<=s.columns&&s.columns<=s.rows&&s.rows<=s.blocks);
  const live=s.blocks-s.empty;
  assert(s.units<=live&&live<=s.classes&&s.classes<=s.nonzero);
  assert(s.classes<=live*domain.input&&s.nonzero<=live*domain.width);
  assert(s.classes-s.units<=live*(domain.input-1));
  const decomposition={
    zero:s.terms-s.nonzero,
    repeatedMagnitude:s.nonzero-s.classes,
    identity:s.units,
    multiplications:s.classes-s.units
  };
  assert.equal(Object.values(decomposition).reduce((a,b)=>a+b),p.routeMacs);
  return decomposition;
}
export function plan(dir){
  const {plan,codec}=derive();
  const binding=read(dir,'binding'),run=read(dir,'prefill');
  assert.equal(binding.codec,codec);
  assert.equal(binding.plan,identity(plan));
  assert.equal(binding.program,identity(arithmetic(plan,binding.tileRows)));
  for(const image of [binding.source,binding.target]){
    assert.equal(image.length,3);
    for(const value of image)assert.match(value,digest);
  }
  for(const [i,value] of binding.source.entries())assert.notEqual(value,binding.target[i]);
  assert.equal(selection.selected,parent.worker.workerSha256);
  const decomposition=reconcile(run,plan.domain);
  const steps=[];
  function add(id,value,files,...requires){
    const sources=files.map(path=>[path,identity(readFileSync(path,'utf8'))]);
    steps.push({id,requires,payloadKappa:identity({value,sources})});
    return id;
  }
  const provider=add('browser',authority,['prism/settle/lifecycle.json','prism/port-source/selection.json']);
  const coefficient=add('codec',codec,['tools/scaled/lower.mjs','prism/products/rows.rs'],provider);
  const support=add('signed-support',plan,['prism/obligations/magnitude.mjs','prism/obligations/demand.mjs',
    'test/browser-quotient.test.mjs'],coefficient);
  const image=add('compare',binding,['tools/quotient/build.sh','tools/quotient/qualify.sh','tools/port-source/qualify.sh','tools/quotient/lower.mjs',
    'tools/dispatch/lower.mjs','tools/lanes/browser.sh'],support,provider);
  const census=add('before-gather',run.support,['tools/quotient/probe.mjs','tools/dispatch/diagnostic.mjs',
    'tools/interleave/trial.mjs','tools/probe-browser.mjs'],image);
  const ordered=add('checked-rows',run,['tools/interleave/observe.mjs'],census);
  const evidence=disclosure(run,plan.domain);
  const dependence=add('coefficient-support',evidence,['tools/quotient/support.mjs','tools/joins/lower.mjs'],coefficient,census);
  add('reconcile',decomposition,['tools/quotient/verify.mjs','test/browser-quotient-receipt.test.mjs'],ordered,support,dependence);
  return {graph:{action:'create',initialCredits:authority.checkpoint.credits,steps},decomposition,evidence};
}
export function verify(dir){
  const {graph,decomposition,evidence}=plan(dir);
  assert.deepEqual(decomposition,read(dir,'terms'));
  assert.deepEqual(evidence,read(dir,'support'));
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='compare'){
    const {decomposition}=plan(dir);
    assert.deepEqual(read(dir,'binding'),read('prism/quotient','binding'));
    assert.deepEqual(decomposition,read('prism/quotient','terms'));
    assert.deepEqual(read(dir,'prefill').support,read('prism/quotient','prefill').support);
    console.log(decomposition);
  }else if(action==='issue'){
    const {graph,decomposition,evidence}=plan(dir);
    const receipt=await issue(graph);
    check(graph,receipt);
    writeRecord(join(dir,'terms.json'),decomposition);
    writeRecord(join(dir,'support.json'),evidence);
    writeRecord(join(dir,'equivalence.json'),receipt);
  }
  if(action!=='compare')console.log(verify(dir));
}
