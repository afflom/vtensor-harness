// Every operation owns a CPU lane until its reader has settled, including
// after cancellation. Preserve the declaration order in the root witness.
export async function resolveExtents(requests,capacity,signal,execute){
  if(!Number.isSafeInteger(capacity)||capacity<1||!requests.length)
    throw Error('No admissible verification plan');
  signal?.throwIfAborted();
  const stop=new AbortController();
  const lifetime=signal?AbortSignal.any([signal,stop.signal]):stop.signal;
  let cursor=0;
  const result=new Array(requests.length);
  async function lane(){
    try{
      while(cursor<requests.length){
        lifetime.throwIfAborted();
        const index=cursor++;
        const {bytes,kappa}=await execute(requests[index],index,lifetime);
        if(!Number.isSafeInteger(bytes)||bytes!==requests[index].bytes||
           kappa!==requests[index].kappa)throw Error('Unbound verification result');
        result[index]={bytes,kappa};
      }
    }catch(error){stop.abort(error);}
  }
  await Promise.all(Array.from({length:Math.min(requests.length,capacity)},lane));
  lifetime.throwIfAborted();
  return result;
}
