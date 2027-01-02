import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decide,plan,replay} from '../tools/zip/verify.mjs';
import {report} from '../tools/zip/report.mjs';
import summary from '../prism/zip/summary.json' with {type:'json'};
import sealed from '../prism/zip/graph.json' with {type:'json'};
import control from '../prism/linear-use/lifecycle.json' with {type:'json'};

const dir='prism/zip';
test('shared arithmetic is priced on complete fresh launches and fails the promotion gate',()=>{
  assert.match(replay(dir),/^blake3:/);
  const {selected,gate,checks}=decide(summary);
  assert(!gate.eligible);
  assert.equal(selected,control.wasmSha256);
  assert(checks.combined.some(r=>r.workload==='prefill'&&r.candidate>r.control));
  assert.equal(summary.exposure.workloads.generation.candidate.sharedBlocks,0);
  assert(summary.exposure.workloads.prefill.candidate.sharedBlocks>0);
  assert.equal(report(dir),readFileSync(dir+'/README.md','utf8'));
});
test('the receipt binds occupancy, traffic, arithmetic, execution and observation order independently',()=>{
  for(const change of [
    x=>x.initial.prefill[0].runtimePeakBytes++,
    x=>x.independent.generation[0].sourceBytes++,
    x=>x.initial.prefill[0].logicalMacs++,
    x=>x.exposure.workloads.prefill.candidate.executedProducts++,
    x=>x.numerics.scores--,x=>x.independent.prefill[0].wallMs++
  ]){
    const result=structuredClone(summary);
    change(result);
    assert.notDeepEqual(plan(dir,result),sealed);
  }
  const result=structuredClone(summary);
  result.initial.prefill.shift();
  assert.throws(()=>decide(result));
});
