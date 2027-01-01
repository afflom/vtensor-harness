import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {hash} from '../pins/lower.mjs';
import {clocks,labels} from './clock.mjs';

export function checkPhases(rows,control,candidate,suffix){
  const emitted={};
  for(const [key,sample] of Object.entries({control,candidate})){
    const {original,binding,next}=JSON.parse(execFileSync(process.execPath,
      ['tools/critical/profile.mjs',key],{encoding:'utf8'}));
    assert.equal(original,sample.binding.operand.prelude);
    assert.equal(hash(next),binding.operand.prelude);
    assert.notEqual(original,binding.operand.prelude);
    emitted[key]={binding:identity(binding),prelude:hash(next)};
    if(suffix!==undefined)emitted[key].worker=hash(next+suffix);
  }
  const remaining=[...rows.control,...rows.candidate];
  for(const key of Object.keys(emitted))assert.equal(rows[key].length,2);
  const groups={};
  for(const name of ['prefill','trial']){
    const expected=control.runs[name];
    groups[name]={control:[],candidate:[]};
    for(const variant of Object.keys(emitted)){
      const at=remaining.indexOf(rows[variant].find(r=>r.name===name));
      assert(at>=0);
      const [r]=remaining.splice(at,1),p=r.costs;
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
      groups[name][variant]=partition(p,variant);
      groups[name][variant].throughPublishUs=published;
      groups[name][variant].otherUs=outside;
    }
  }
  assert.equal(remaining.length,0);
  return groups;
}

// Intervals for independent leaves overlap. For a successful nonempty
// gather only the last completion can delay the join past every peer.
export function partition(p,variant){
  const total=key=>labels.reduce((n,label)=>n+p[label+key],0);
  const groups=total('Last'),tail=total('TailUs');
  assert(groups>0&&groups<=p.phaseExperts);
  for(const label of labels)if(!p[label+'Last'])assert.equal(p[label+'TailUs'],0);
  // A separately rounded interval can differ from the sum of its two
  // separately rounded parts by at most one microsecond per gather.
  assert(Math.abs(tail-p.lastReadUs-p.lastCheckUs)<=groups);
  assert(tail<=p.allLeafUs+groups);
  assert(p.allLeafUs<=p.phaseArrivalUs+p.phaseSettleUs+groups);
  assert.equal(p.grantLeaves,p.issuedLeaves);
  assert.equal(p.issuedLeaves,p.joinedLeaves);
  assert(p.grantIssueUs+p.grantSliceUs<=p.phaseGrantUs+p.issuedLeaves+p.phaseExperts/2);
  assert(p.demandSliceUs<=p.phaseArrivalUs+(p.demandLeaves+p.phaseExperts)/2);
  const views=p.demandLeaves+p.grantLeaves;
  assert(['control','candidate'].includes(variant));
  // The control constructs one demand-side slice per missing key, even
  // when the read is already owned. Cross-check the projected worker
  // against the existing independent materializer's actual leaf count.
  const reads=variant==='control'?p.demandLeaves:p.leafReads;
  if(variant==='candidate'){
    assert.equal(p.joinedViews,p.joinedLeaves);
    assert.equal(p.requestedViews,reads);
    assert.equal(p.openedViews,reads);
    assert.equal(views,reads);
  }
  assert(reads>=p.joinedLeaves&&reads>=groups);
  return {views,reads,duplicateViews:views-reads,groups,tailUs:tail};
}
