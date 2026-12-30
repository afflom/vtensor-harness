import test from 'node:test';
import assert from 'node:assert/strict';
import {admission,checkTeams} from '../tools/workspace/admission.mjs';
import {evaluate,evidence,plan,replay} from '../tools/workspace/report.mjs';
import {check} from '../tools/qualify-flows.mjs';
import receipt from '../prism/workspace-trial/receipt.json' with {type:'json'};
import {fixture} from '../tools/workspace/fixture.mjs';

test('workspace trial binds the measured release and independent issuer receipt',()=>{
  const data=evidence();
  if(fixture.version===data.fixture.version)assert.deepEqual(data.fixture,fixture);
  assert.equal(check(plan(data),receipt),receipt.checkpoint.checkpointKappa);
  data.pair.results[0].activity.readBytes++;
  assert.throws(()=>check(plan(data),receipt));
});

test('per-host replay refuses additional reservations that displace a peer',()=>{
  const data=evidence();
  const {control,candidate,lost,paired}=evaluate(data);
  assert.deepEqual(lost,data.comparison.results.map((_,i)=>i));
  assert(control.peers.flat().every(Boolean));
  assert(!candidate.peers.flat().some(Boolean));
  assert.deepEqual(candidate.graphs,control.graphs);
  assert(paired.deliveries.every(r=>r.graphs===1));
  assert(paired.deliveries[1].ms<paired.deliveries[0].ms);
  // Reprice only the placement. Admissions now match independently of
  // timing, I/O and the module label. No numerical experiment is inferred.
  const [a,b,c,d]=data.comparison.results;
  for(const [to,from] of [[b,a],[c,d]]){
    to.plans=from.plans;
    to.initial=from.initial;
  }
  assert.deepEqual(evaluate(data).lost,[]);
});

test('a shorter run cannot hide changed work, identity, scores or incomplete delivery',()=>{
  for(const mutate of [
    d=>d.comparison.results.pop(),
    d=>d.comparison.results[1].module=d.comparison.results[0].module,
    d=>d.pair.weights=d.pair.runtime,
    d=>d.pair.results[1].input=d.pair.results[0].input,
    d=>d.comparison.results[1].scores[0][1][0][1]+=1,
    d=>d.pair.results[0].timings.cache_n++,
    d=>d.comparison.results[0].timings.prompt_n--,
    d=>d.pair.results[0].timings.predicted_n--,
    d=>d.pair.results[0].graphs=[],
    d=>d.pair.results.pop(),
    d=>d.pair.context--,
    d=>delete d.pair.results[0].activity.readBytes
  ]){
    const data=evidence();
    mutate(data);
    assert.throws(()=>evaluate(data),String(mutate));
  }
});

test('capacity and actual overlap are independent requirements',()=>{
  for(const mutate of [
    d=>d.pair.host.threads=1,
    d=>d.pair.snapshots=d.pair.snapshots.map(s=>[s[0],0]),
    d=>d.pair.snapshots.push([d.pair.host.threads,1]),
    d=>d.pair.initial.quote--,
    d=>d.pair.plans[1].capacity++,
    d=>d.pair.plans[2].capacity=d.pair.peer.graph+1,
    d=>d.pair.peer.bytes++,
    d=>d.pair.host.bytes=d.pair.initial.quote-d.pair.initial.live,
    d=>d.comparison.results[1].initial.mapped++
  ]){
    const data=evidence();
    mutate(data);
    assert.throws(()=>evaluate(data),String(mutate));
  }
});

test('repeat preserves the partial loss instead of pooling hosts by speed',()=>{
  for(const {control,candidate,lost} of replay()){
    assert(lost.length);
    for(const [i,rows] of control.peers.entries()){
      const expected=rows.filter(Boolean).length>candidate.peers[i].filter(Boolean).length;
      assert.equal(lost.includes(i),expected);
    }
  }
});

test('release qualification requires both admission and live independent computation',()=>{
  const {pair,comparison}=evidence();
  const rejected=comparison.results.find(r=>r.arm==='candidate');
  assert.throws(()=>admission({bytes:rejected.admitted.physical,threads:rejected.workers},
    rejected.initial,rejected.plans[0]),/no admissible/);
  const workspace=admission(pair.host,pair.initial,pair.plans[1]);
  const rows=pair.results.map(({input,scores,graphs,timings,activity})=>({
    input,output:JSON.stringify(scores),graphs:graphs.length,timings,activity
  }));
  // Unit-test the validator. The isolated rows here are synthetic copies.
  const trial={workspace,maximum:pair.host.threads,snapshots:pair.snapshots,overlap:rows,isolated:structuredClone(rows)};
  checkTeams(trial);
  for(const mutate of [
    d=>d.workspace.peer.bytes--,
    d=>d.overlap[0].graphs=0,
    d=>d.isolated[0].output+='x',
    d=>d.isolated[1].timings.cache_n++,
    d=>d.snapshots=[],
    d=>d.overlap[1].activity.readBytes=-1
  ]){
    const copy=structuredClone(trial);
    mutate(copy);
    assert.throws(()=>checkTeams(copy),String(mutate));
  }
});
