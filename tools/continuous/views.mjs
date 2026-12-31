import {viewAddress} from '../../src/prism/transport.mjs';

// Each span is created by the activated page plan for a particular Blob.
// No entry crosses that ownership boundary. Only demanded coordinates exist.
// A view is a transport commitment. It never discharges payload verification.
export function bindings(){
  const spans=new WeakMap();
  const metrics={viewDerivations:0,viewReuses:0};
  function resolve(span,name,offset,stride,role){
    const ordinal=(offset-span.start)/stride;
    if(typeof name!=='string'||stride!==span.stride||role!==span.kind||
        !Number.isSafeInteger(ordinal)||ordinal<0||offset>span.end-stride)
      throw Error('Invalid addressed operand');
    let names=spans.get(span);
    if(!names)spans.set(span,names=new Map());
    let entries=names.get(name);
    if(!entries)names.set(name,entries=new Map());
    const resolved=entries.get(ordinal);
    if(resolved){
      metrics.viewReuses++;
      return resolved;
    }
    const payload=span.leaf(ordinal);
    const frame=Object.freeze({payload,view:viewAddress(payload,name,offset,stride,role)});
    metrics.viewDerivations++;
    entries.set(ordinal,frame);
    return frame;
  }
  return {resolve,metrics};
}
