import assert from 'node:assert/strict';
import {quote} from '../../src/host/capacity.mjs';

const positive=n=>Number.isSafeInteger(n)&&n>0;
const count=n=>Number.isSafeInteger(n)&&n>=0;
export function placement(initial,{graph,capacity}){
  const {mapped,workspace,live,quote,fixed,minimum,swap,backing}=initial;
  assert([graph,capacity,mapped,live,minimum].every(positive));
  assert([workspace,fixed,swap,backing].every(count));
  assert(minimum<=graph&&graph<=capacity&&workspace+backing<=mapped);
  assert.equal(fixed,live-workspace+swap-backing);
  assert.equal(quote,fixed+Math.max(graph,mapped));
}

// Admission and delivery are separate obligations. Recompute using the
// same host sample, without charging already-resident pages a second time.
export function admission(host,initial,plan){
  assert(positive(host.bytes)&&positive(host.threads));
  placement(initial,plan);
  const peer=quote(host,()=>initial,new Set());
  assert(peer,'The primary reservation leaves no admissible simultaneous peer on this host');
  return {host,initial,plan,peer};
}

export function checkTeams({workspace,maximum,snapshots,overlap,isolated}){
  const {host,initial,plan}=workspace;
  assert.deepEqual(admission(host,initial,plan),workspace);
  assert(host.threads<=maximum);
  assert(overlap.length>1&&overlap.length===isolated.length);
  assert(snapshots.some(s=>s.length===overlap.length&&s.every(positive)));
  for(const s of snapshots)assert(s.every(count)&&s.reduce((a,b)=>a+b,0)<=maximum);
  for(const [i,row] of overlap.entries()){
    assert.equal(row.input,isolated[i].input);
    assert.equal(row.output,isolated[i].output);
    for(const item of [row,isolated[i]]){
      assert.equal(item.timings.cache_n,0);
      assert(positive(item.timings.prompt_n)&&positive(item.timings.predicted_n));
      assert(positive(item.graphs)&&count(item.activity.readBytes));
    }
  }
}
