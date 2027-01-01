// A port has one detached verification at a time. Only a successful,
// matching reply returns that port to the current activation cohort.
export function team(jobs,capacity,pool,resolve,create){
  const idle=[];
  let active=0;
  const verify=pool(capacity,async({source,start,bytes,kappa},signal)=>{
    signal.throwIfAborted();
    const part=Blob.prototype.slice.call(source,start,start+bytes);
    if(part.size!==bytes)throw Error('Incomplete fixed operand');
    const port=idle.pop()??create();
    const {promise,resolve:done,reject}=Promise.withResolvers();
    const cancel=()=>reject(signal.reason);
    let reusable=false;
    try{
      port.onmessage=({data})=>{
        if(data?.error||data?.bytes!==bytes||data?.kappa!==kappa)
          reject(Error('Fixed extent identity mismatch'));
        else done(data);
      };
      port.onerror=port.onmessageerror=()=>reject(Error('Verification worker failed'));
      signal.addEventListener('abort',cancel,{once:true});
      port.postMessage(part);
      const result=await promise;
      signal.throwIfAborted();
      reusable=true;
      return result;
    }finally{
      signal.removeEventListener('abort',cancel);
      port.onmessage=port.onerror=port.onmessageerror=null;
      if(reusable&&active)idle.push(port);
      else port.terminate();
    }
  });
  return async(blobs,signal)=>{
    active++;
    try{
      const demands=jobs.map(job=>({...job,source:blobs[job.shard]}));
      return await resolve(demands,capacity,signal,(request,_,scope)=>verify(request,scope));
    }finally{
      if(!--active)while(idle.length)idle.pop().terminate();
    }
  };
}
