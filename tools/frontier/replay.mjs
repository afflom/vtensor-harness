import {compileIntent,identity} from '../../src/prism/intent.mjs';
import {executionFrontier} from '../../src/prism/frontier.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
function check(ok){if(!ok)throw Error('Physical execution disagreement');}
export async function replay({coordinates,width,stride,routes,semantics},run){
  const start=performance.now();
  const reference=await run([width,stride,...routes.flatMap(route=>[route.length,...route])]);
  const count=routes.flat().length;
  const rows=reference.length/count;
  check(Number.isSafeInteger(rows)&&rows>0);
  const operation='contract';
  const representation=identity({width,stride,rows,semantics});
  const scope=Object.freeze({});
  const grant=Object.freeze({scope,operations:Object.freeze([operation])});
  const views=coordinates.map((operand,index)=>Object.freeze({
    scope,index,operation,semantics,operand,inputs:Object.freeze([operand,null]),representation,port:0,byteLength:stride,live:()=>true,
    // Explicit physical objective for qualification: minimize encoded bytes
    // traversed under the actual output reservation. Never price them as time.
    quote:n=>({unit:'encoded-bytes',bytes:n*rows*reference.BYTES_PER_ELEMENT,cost:stride})
  }));
  const requests=routes.flatMap((route,activation)=>{
    const prior=identity({activation,route});
    const bindings={input:identity({activation,width})};
    const nodes=route.map((index,slot)=>{
      bindings['operand'+slot]=coordinates[index];
      return {id:'row'+slot,operation,semantics,inputs:['operand'+slot,'input']};
    });
    const intent=compileIntent({nodes,outputs:nodes.map(n=>n.id)},bindings,prior);
    const evidence=new Set([prior,...Object.values(bindings)]);
    return route.map((index,i)=>Object.freeze({intent,key:intent.results[i],activation,index,evidence}));
  });
  const setupMs=performance.now()-start;
  const results=[];
  const pair=[false,true];
  const orders=[...pair,...pair.toReversed()];
  for(const shared of [...orders,...orders.map(x=>!x)]){
    let free=reference.byteLength,metrics,elapsed=0;
    // Separate leases in the control, one canonical lease per operand in
    // the candidate. All other readiness and execution machinery is equal.
    const dispatch=executionFrontier({
      operations:[operation],bind:({index})=>shared?views[index]:Object.freeze({...views[index]}),
      authorize:()=>grant,ready:r=>r.evidence,
      workspace:{available:()=>free,acquire(bytes,view){
        check(bytes<=free);free-=bytes;return {bytes,view,release(){free+=bytes;}};
      }},
      async execute(view,batch){
        const before=performance.now();
        const bits=await run([view.index,...batch.map(r=>r.activation)]);
        elapsed+=performance.now()-before;
        check(bits.length===batch.length*rows);
        return batch.map((_,i)=>({ok:true,value:bits.slice(i*rows,(i+1)*rows)}));
      },
      tracer:{startSpan:()=>({setAttributes(a){metrics=a;},end(){}})}
    });
    const before=performance.now();
    const values=await Promise.all(requests.map(dispatch));
    const totalMs=performance.now()-before;
    check(free===reference.byteLength);
    for(const [i,{state,key,value}] of values.entries()){
      check(state==='complete'&&key===requests[i].key&&value.length===rows);
      check(value.every((bits,j)=>bits===reference[i*rows+j]));
    }
    results.push({shared,totalMs,executorMs:elapsed,...metrics});
  }
  return {setupMs,matchedRows:reference.length,output:kappa(new Uint8Array(reference.buffer,
    reference.byteOffset,reference.byteLength)),results};
}
export {kappa};
