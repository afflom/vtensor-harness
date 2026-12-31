import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validate,verify,plan} from '../tools/frontier/verify.mjs';
import {relation} from '../tools/frontier/relation.mjs';
import record from '../prism/frontier/observations.json' with {type:'json'};
import parent from '../prism/concurrent-products.json' with {type:'json'};

test('the Console graph joins only disclosed consumers and preserves every private fold',()=>{
  const dir='prism/frontier';
  assert.match(verify(dir),/^blake3:/);
  const {steps}=plan(dir);
  const shared=steps.filter(s=>s.id.startsWith('traverse-'));
  const privateOutputs=steps.filter(s=>s.requires.some(id=>shared.some(producer=>producer.id===id)));
  assert.equal(shared.length,parent.observation.distinct);
  assert.equal(privateOutputs.length,parent.observation.requests);
  for(const producer of shared){
    const actual=privateOutputs.filter(s=>s.requires.includes(producer.id))
      .flatMap(s=>s.requires.filter(id=>id.startsWith('ready-')));
    assert.deepEqual(new Set(actual),new Set(producer.requires.filter(id=>id.startsWith('ready-'))));
  }
});
test('digest, private completion, traversal counts, storage and timing are independent obligations',()=>{
  const data=relation();
  for(const corrupt of [
    r=>r.browser.output=r.payload,
    r=>r.linux.results.reverse().pop(),
    r=>r.linux.results[0].executorMs=r.linux.results[0].totalMs+1,
    ...['workspace_peak_bytes','completed','traversals','operand_bytes','logical_bytes'].map(
      name=>r=>r.browser.results[1]['prism.frontier.'+name]--)
  ]){
    const copy=structuredClone(record);
    corrupt(copy);
    assert.throws(()=>validate(copy,data));
  }
});

test('the peer review receives balanced public counters without operands or output digests',async()=>{
  const {sharedTrials}=await import('../.agents/skills/prism-host-performance/scripts/review.mjs');
  const disclosed=sharedTrials(record);
  assert(!JSON.stringify(disclosed).includes('blake3:'));
  for(const {trials} of Object.values(disclosed))
    assert.equal(trials.filter(t=>t.shared).length,trials.filter(t=>!t.shared).length);
  assert.throws(()=>sharedTrials({...record,browser:{...record.browser,output:record.payload}}));
});
