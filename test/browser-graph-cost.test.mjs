import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {review} from '../tools/graph-cost/verify.mjs';
import {application} from '../tools/graph-cost/admit.mjs';
import {check} from '../tools/qualify-flows.mjs';
const read=file=>JSON.parse(readFileSync(file));
const evidence=name=>read('prism/graph-cost/'+name+'.json');

test('only the bound target and current evidence may authorize the browser measurement',async()=>{
  const result=await review(read);
  const {costs}=result.diagnostic;
  for(const v of Object.values(costs)){
    assert.equal(v.total,v.other+v.gather+v.join+v.dispatch);
    assert.equal(v.denseDispatch,Object.entries(v.components.dispatch)
      .filter(([k])=>k.startsWith('MUL_MAT/')).reduce((s,[,us])=>s+us,0));
    assert(v.dense>=v.denseCoefficients&&v.routed>0);
  }
  const proposal=evidence('proposal'),guest=evidence('admission'),grant=evidence('permission');
  const run=platform=>check(application(proposal,guest,platform),grant);
  assert.equal(run(result),grant.checkpoint.checkpointKappa);
  assert.throws(()=>run({...result,trial:{...result.trial,current:false}}));
  assert.throws(()=>run({...result,shell:{...result.shell,receipt:result.platform}}));
  assert.throws(()=>run({...result,targets:result.targets.filter(t=>t.api!==proposal.target)}));
  grant.checkpoint.steps.at(-1).requires.shift();
  assert.throws(()=>run(result));
});
