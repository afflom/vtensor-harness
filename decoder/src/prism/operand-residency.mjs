// Borrow the exact physical span only for the duration of the observation.
// The provider is trusted with read access to the guest. Never cache a
// detached view across growth or infer provenance from a numerical offset.
export function observeOperands(guest,missing){
  const {memory,row_bytes}=guest;
  if(!(memory instanceof WebAssembly.Memory)||typeof row_bytes!=='function'||
      typeof missing!=='function')throw Error('Missing operand observer');
  let calls=0,demandBytes=0,missingBytes=0,affectedCalls=0,observeMs=0;
  const stats=()=>({calls,demandBytes,missingBytes,affectedCalls,observeMs});
  function watch(project){
    if(typeof project!=='function')throw Error('Incomplete projection ABI');
    return function(format,width,at,n,start,out){
      const begin=performance.now();
      const size=(row_bytes(format,width)>>>0)*n;
      if(!Number.isSafeInteger(size)||size<=0||!Number.isSafeInteger(at)||at<0)
        throw Error('Invalid projection range');
      const span=new Uint8Array(memory.buffer,at,size);
      const lost=missing(span);
      if(!Number.isSafeInteger(lost)||lost<0||lost>size||span.byteLength!==size)
        throw Error('Invalid residency observation');
      observeMs+=performance.now()-begin;
      const result=project(format,width,at,n,start,out);
      calls++;demandBytes+=size;missingBytes+=lost;
      if(lost)affectedCalls++;
      return result;
    };
  }
  return Object.freeze({stats,api:Object.freeze({...guest,
    project_into:watch(guest.project_into),project_ordered_into:watch(guest.project_ordered_into)})});
}
