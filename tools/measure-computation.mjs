// Run the same witnessed operation through two authorizations. The Console
// evidence is replayed locally. No timing below measures a remote RPC.
import assert from 'node:assert/strict';
import evidence from '../prism/computation.json' with {type:'json'};
import {address} from '../src/prism/admission.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {causalState,consoleDot,consoleSurface,localDot,localSurface,
  tensorContract,tensorProvider} from '../src/prism/computation.mjs';

const {x,y,kappaEval}=evidence.runs.find(r=>r.executionResult.nextStateName==='Witnessed').executionResult;
const operands=[x,y].map(v=>{
  const data=new Uint8Array(Int32Array.BYTES_PER_ELEMENT);
  new DataView(data.buffer).setInt32(0,v,true);
  return data;
});
const prior=address({root:tensorContract.semantics});
const extent=new ArrayBuffer(operands.reduce((n,b)=>n+b.length,Int32Array.BYTES_PER_ELEMENT));
const capacity=()=>extent.byteLength;
const otel=createTelemetry();
const records=[];
try {
  for (const [surface,execute] of [[consoleSurface,consoleDot],[localSurface,localDot]]) {
    const p=tensorProvider({...tensorContract,surface,execute,capacity,alive:()=>capacity()>0,otel});
    const measure=read=>{
      const start=performance.now();
      const value=read();
      const micros=Math.ceil((performance.now()-start)*1000);
      assert.equal(value,kappaEval);
      return {bytes:capacity(),micros};
    };
    const resolve=async quotes=>{
      const sequence=causalState(prior);
      const {receipt,value}=await p.resolve({sequence,operands,quotes});
      assert.equal(value,kappaEval);
      assert.equal(sequence.head,receipt.successor);
      if (records.length) assert.equal(receipt.successor,records[0].successor);
      records.push(receipt);
      return receipt;
    };
    const receipt=await resolve([measure(()=>execute(x,y))]);
    // The second request discloses the verified result as its sole input.
    const byPlacement=new Map([[receipt.placement,receipt]]);
    const start=performance.now();
    const borrowed=byPlacement.get(receipt.placement);
    const lookupMicros=Math.ceil((performance.now()-start)*1000);
    const saved=await resolve([{receipt:borrowed,bytes:capacity(),micros:lookupMicros}]);
    assert.equal(saved.costs.avoided,1);
  }
  const {spans}=await otel.snapshot();
  const observations=spans.map(({attributes,events})=>({attributes,events:events.map(e=>e.name)}));
  assert.equal(records.length,observations.length);
  console.log(JSON.stringify({records,observations},null,2));
} finally {
  await otel.shutdown();
}
