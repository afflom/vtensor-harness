import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {readFileSync} from 'node:fs';
import {writeRecord} from '../qualify-flows.mjs';

// Every frame commits to the actual delivered bytes and its original
// coordinate. Physical source runs and copies are free to differ.
export function report({activation,layout,stats}){
  const {delivered,sourceBytes,ringRuns,reusedAddressBytes,forwardedBytes,transportPeakBytes,
    addressHits,failed,inFlight,unconfirmed}=stats;
  assert(!failed&&!inFlight&&!unconfirmed&&layout.length);
  let exactFrames=0,largest=0;
  const totals=[0,0,0,0];
  const ordered=layout.map(([i,offset,size,bytes,source,runs,reuse,payload,view])=>{
    assert([i,offset,size,bytes,source,runs,reuse].every(n=>Number.isSafeInteger(n)&&n>=0));
    assert(bytes<=size&&reuse<=bytes);
    if(source===bytes&&runs===1&&reuse===bytes)exactFrames++;
    largest=Math.max(largest,bytes);
    for(const k of [payload,view])assert.match(k,/^blake3:[0-9a-f]{64}$/);
    [bytes,source,runs,reuse].forEach((n,j)=>totals[j]+=n);
    return [i,offset,size,bytes,payload,view];
  });
  assert.deepEqual(totals,[delivered,sourceBytes,ringRuns,reusedAddressBytes]);
  return {provider:activation.providerKappa,order:identity(ordered),frames:ordered.length,largest,exactFrames,
    delivered,sourceBytes,ringRuns,reusedAddressBytes,forwardedBytes,transportPeakBytes,addressHits};
}
if(import.meta.main){
  const [out,...files]=process.argv.slice(2);
  const observations=files.map(f=>report(JSON.parse(readFileSync(f))));
  const [{provider,order,frames,delivered}]=observations;
  for(const row of observations)assert.deepEqual([row.provider,row.order,row.frames,row.delivered],
    [provider,order,frames,delivered]);
  writeRecord(out,observations);
}
