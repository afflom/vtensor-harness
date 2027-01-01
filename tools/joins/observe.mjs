import assert from 'node:assert/strict';
import {extra} from './fields.mjs';
import {verifySample as validate,observe} from '../ready/observe.mjs';
import baseline from '../../prism/ready/lifecycle.json' with {type:'json'};

export function checkJoins(p,elapsedMs){
  observe(p);
  for(const field of Object.values(extra))assert(Number.isSafeInteger(p[field])&&p[field]>=0,field);
  const joins=p.readJoins+p.inlineJoins+p.proveJoins;
  assert(p.pricedJoins<=joins&&joins<=p.transportProducts);
  const micros=p.readMicros+p.inlineMicros+p.proveMicros;
  // One owner settles an edge before measuring the next. Each edge and
  // the enclosing interval can round by at most half a microsecond.
  assert(micros<=Math.ceil(elapsedMs*1000)+joins/2);
  assert.equal(p.siblingIssuedBytes,p.siblingJoinedBytes+p.siblingWithdrawnBytes);
  assert(p.siblingIssuedBytes<=p.issuedBytes&&p.siblingJoinedBytes<=p.joinedBytes);
  assert(p.siblingWithdrawnBytes<=p.withdrawnBytes);
  assert(p.routeMacs>=p.routeCoefficients&&p.routeCoefficients>=p.transportProducts);
  assert.equal(p.routeCoefficients===p.routeMacs,p.transportColumns===p.transportProducts);
}
export function verifySample(sample){
  validate(sample);
  assert.notEqual(sample.worker.workerSha256,baseline.worker.workerSha256);
  for(const [name,run] of Object.entries(sample.runs)){
    const prior=baseline.runs[name];
    const p=run.pins;
    checkJoins(p,run.elapsedMs);
    for(const field of ['transportColumns','transportProducts'])assert.equal(p[field],prior.pins[field],field);
    assert.equal(p.siblingWithdrawnBytes,0);
  }
  // First encounter has no sibling authority, continuation does.
  assert.equal(sample.runs.cold.pins.siblingIssuedBytes,0);
  assert(sample.runs.trial.pins.siblingJoinedBytes>0);
  assert(sample.runs.prefill.pins.routeMacs>sample.runs.prefill.pins.routeCoefficients);
}
