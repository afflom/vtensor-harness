import {join} from 'node:path';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {verify} from './verify.mjs';
import {read,graph,sources} from '../headers/verify.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import reference from '../../prism/rounded/forward-control-prefill.json' with {type:'json'};
import lifecycle from '../../prism/rounded/check-candidate-lifecycle.json' with {type:'json'};

export function agree(r,runs){
  for(const name of ['scores','binding','usage','preflight','loaderBytes','verificationBytes','leafReads','unconfirmed'])
    assert.deepEqual(r[name],reference[name],name);
  for(const name of ['transportColumns','routeMacs','routeCoefficients','localUniqueBytes'])
    assert.equal(r.counters[name],reference.counters[name],name);
  assert(!r.volume&&r.sourceBytes>=r.counters.localUniqueBytes);
  for(const field of ['runtimePeakBytes','transportPeakBytes','sourceBytes'])
    assert(Number.isSafeInteger(r[field])&&r[field]>0);
  assert(r.counters.poolPeakBytes<=r.counters.poolCapacityBytes);
  assert.equal(r.counters.operandPins,r.counters.operandDrains);
  assert.deepEqual(Object.keys(runs),Object.keys(lifecycle));
  for(const [key,expected] of Object.entries(lifecycle)){
    const {sourceBytes,...numeric}=runs[key];
    const {sourceBytes:prior,...oracle}=expected;
    assert.deepEqual(numeric,oracle,key);
    assert(Number.isSafeInteger(sourceBytes)&&sourceBytes>=0);
    if(!prior)assert.equal(sourceBytes,0,key);
  }
}

export async function evidence(dir,publish=false){
  const comparison=await verify(dir);
  const programs=sources(['tools/whole/probe.mjs','tools/whole/measure.sh','tools/whole/evidence.mjs',
    'tools/probe-browser.mjs','tools/coefficient-grant/probe.mjs','tools/cover/trial.mjs',
    'tools/occupancy/probe.mjs','tools/grid-translation/probe.mjs']);
  const [gap,damage,r,runs]=['gap','damage','prefill','lifecycle'].map(k=>read(dir,k));
  for(const t of [gap,damage])assert.deepEqual(t,read('prism/rounded','check-candidate-'+t.task));
  assert.equal(gap.task,'gap');
  assert.equal(damage.task,'damage');
  agree(r,runs);
  const plan=graph([['application',[],comparison],['observer',['application'],programs],
    ['rejections',['observer'],[gap,damage]],['fresh',['observer'],r],
    ['continuation',['observer'],runs],['agreement',['rejections','fresh','continuation'],[reference,lifecycle]]]);
  const path=join(dir,'evidence.json');
  if(publish&&!existsSync(path))writeRecord(path,await issue(plan));
  return check(plan,read(dir,'evidence'));
}
if(import.meta.main)console.log(await evidence(process.argv[2],process.argv[3]==='issue'));
