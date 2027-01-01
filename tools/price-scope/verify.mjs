// Reuse the deployed numerical, occupancy and mirrored performance contracts.
// The diagnostic has no vote on launch time.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior,evaluate} from '../column-domain/verify.mjs';
import {resolve as settle} from '../column-domain/resolve.mjs';
import {execution} from '../grid-index/meter.mjs';
import {checkJoins} from '../joins/observe.mjs';
import {verifyRun} from '../interleave/observe.mjs';
import {partition} from '../settle/observe.mjs';
import {resolve} from './lower.mjs';
import {work,meter} from './meter.mjs';
import previous from '../../prism/column-domain/exposure.json' with {type:'json'};
import authority from '../../prism/column-domain/equivalence.json' with {type:'json'};
import parent from '../../prism/settle/lifecycle.json' with {type:'json'};
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const sources=paths=>paths.map(p=>[p,identity(readFileSync(p,'utf8'))]);

export function plan(dir){
  const receipt=prior('prism/column-domain');
  const selection=evaluate(dir),decision=settle(selection);
  const scope=read(dir,'scope'),program=read(dir,'meter');
  assert.deepEqual(scope,resolve(undefined,read(dir,'emission')).proof);
  assert.equal(scope.columns,identity(read(dir,'projection')));
  assert.deepEqual(program,meter().proof);
  assert.equal(program.source,scope.target);
  const sample=read(dir,'exposure');
  assert.match(sample.module,/^[a-f0-9]{64}$/);
  assert(![selection.combined.control,selection.combined.candidate,previous.module].includes(sample.module));
  assert.equal(sample.workers,selection.combined.workers);
  verifyRun(sample,parent.runs.prefill);
  checkJoins(sample.pins,sample.elapsedMs);
  partition(sample.pins);
  assert.equal(sample.operands,parent.runs.prefill.operands);
  for(const key of ['routeMacs','routeCoefficients','transportColumns','transportProducts'])
    assert.equal(sample.pins[key],parent.runs.prefill.pins[key]);
  const observed=work(sample);
  const priorWork=execution(previous);
  assert.equal(priorWork.evaluations,scope.original);
  assert.equal(observed.evaluations,scope.evaluations);
  assert.equal(observed.executedProducts+observed.eliminatedByEquivalence+observed.eliminatedByScope,
    sample.pins.routeMacs+observed.acquisition.bindingProducts*(scope.original-1));
  const steps=[];
  const add=(id,requires,evidence,files)=>steps.push({id,requires,payloadKappa:identity({evidence,files:sources(files)})});
  add('prior',[],{receipt,priorWork},['prism/column-domain/exposure.json','prism/column-domain/projection.json']);
  add('admission',['prior'],scope,['tools/price-scope/lower.mjs','tools/price-scope/build.sh','tools/pareto/build.sh',
    'tools/quotient/build.sh','tools/prices/demand.mjs','tools/prices/lower.mjs','tools/acquired/lower.mjs']);
  add('comparison',['admission'],selection.commitment,['tools/price-scope/qualify.sh','tools/column-domain/measure.sh']);
  add('accounting',['admission'],{program,sample,observed},['tools/price-scope/meter.mjs','tools/price-scope/diagnose.sh',
    'tools/price-scope/probe.mjs','tools/grid-index/diagnose.sh','tools/prices/build.sh','tools/quotient/probe.mjs']);
  add('costs',['comparison'],{confirmation:['generation','prefill'].map(k=>read(dir,'confirmation/'+k)),selection},
    ['tools/column-domain/resolve.mjs','prism/obligations/resolution.mjs']);
  add('settle',['accounting','costs'],decision,['tools/price-scope/verify.mjs','tools/price-scope/report.mjs','test/browser-price-scope.test.mjs']);
  const graph={action:'create',initialCredits:authority.checkpoint.credits,steps};
  return {graph,result:{selection,decision,observed,priorWork}};
}
export function verify(dir){
  const {graph,result}=plan(dir);
  assert.deepEqual(read(dir,'selection'),result);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='issue'){
    const {graph,result}=plan(dir),receipt=await issue(graph);
    check(graph,receipt);
    writeRecord(join(dir,'selection.json'),result);
    writeRecord(join(dir,'equivalence.json'),receipt);
  }
  console.log(verify(dir));
}
