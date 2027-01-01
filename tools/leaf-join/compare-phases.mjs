import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {hash} from '../pins/lower.mjs';
import {clocks} from './phase.mjs';

export function checkPhases(rows,control,candidate,suffix){
  const emitted={};
  for(const [key,sample] of Object.entries({control,candidate})){
    const {original,binding,next}=JSON.parse(execFileSync(process.execPath,
      ['tools/leaf-join/profile.mjs',key],{encoding:'utf8'}));
    assert.equal(original,sample.binding.operand.prelude);
    assert.equal(hash(next),binding.operand.prelude);
    assert.notEqual(original,binding.operand.prelude);
    emitted[key]={binding:identity(binding),prelude:hash(next)};
    if(suffix!==undefined)emitted[key].worker=hash(next+suffix);
  }
  const remaining=[...rows];
  const groups={};
  for(const name of ['prefill','trial']){
    const expected=control.runs[name];
    groups[name]={control:[],candidate:[]};
    for(const variant of ['control','candidate','candidate','control']){
      const r=remaining.shift(),p=r.costs;
      assert.equal(r.name,name);
      assert.equal(r.variant,variant);
      assert.equal(r.binding,emitted[variant].binding);
      assert.equal(r.worker.modelKappa,control.worker.modelKappa);
      if(suffix!==undefined)assert.equal(r.worker.workerSha256,emitted[variant].worker);
      assert.equal(r.wasmSha256,control.wasmSha256);
      assert.deepEqual(r.scores,expected.scores);
      assert.deepEqual(r.usage,expected.usage);
      for(const key of ['routeMacs','routeCoefficients','transportColumns','transportProducts'])
        assert.equal(p[key],expected.pins[key],key);
      for(const key of [...Object.values(clocks),'sourceBytes','runtimePeakBytes','transportPeakBytes',
        'rankOffers','rankPublishes','rankHits','rankReads','rankIncomplete','rankSourceBytesAvoided',
        'rankClaimBytes','rankReleaseBytes','rankPlanningMicros','rankDisplacedBytes','poolRetiredBytes'])
        assert(Number.isSafeInteger(p[key])&&p[key]>=0,key);
      assert(p.rankPublishes+p.rankIncomplete<=p.rankOffers);
      assert(p.phaseExperts>0&&p.phaseExperts<=p.transportProducts);
      assert.equal(p.phaseArrivalUs,p.transportWaitMicros);
      const published=p.phaseSetupUs+p.phaseArrivalUs+p.phaseSettleUs+p.phasePublishUs;
      const outside=r.elapsedMs*1000-published-p.phaseGrantUs;
      assert(outside>=0);
      groups[name][variant].push({...p,throughPublishUs:published,otherUs:outside});
    }
  }
  assert.equal(remaining.length,0);
  return groups;
}
