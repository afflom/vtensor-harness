// A capability is the actual immutable browser object, scoped to a fixed
// complement of a single admitted checkpoint. Digest equality never
// authorizes reading a different backing object. No bytes are cached here.
export function evidencePool(lanes,verify){
  if(!Number.isSafeInteger(lanes)||lanes<1)throw Error('No verification capacity');
  const snapshots=new WeakMap(),queued=new Set();
  let running=0;
  async function execute(job){
    const {request,stop,owner}=job;
    try{
      const proof=await verify(request,stop.signal);
      stop.signal.throwIfAborted();
      if(proof.kappa!==request.kappa||proof.bytes!==request.bytes)
        throw Error('Fixed extent identity mismatch');
      const result=Object.freeze({bytes:proof.bytes,kappa:proof.kappa});
      // File may be invalidated by an external writer. Coalesce concurrent
      // reads but reauthenticate File when it is subsequently reopened.
      if(Object.getPrototypeOf(request.source)===Blob.prototype)
        owner.set(request.coordinate,{proof:result});
      else owner.delete(request.coordinate);
      for(const reader of job.readers)reader.resolve(result);
    }catch(error){
      if(owner.get(request.coordinate)===job)owner.delete(request.coordinate);
      for(const reader of job.readers)reader.reject(error);
    }finally{
      job.readers.clear();
      running--;
      dispatch();
    }
  }
  function dispatch(){
    while(running<lanes&&queued.size){
      const job=queued.values().next().value;
      queued.delete(job);
      running++;
      void execute(job);
    }
  }
  return function resolve(request,signal){
    signal?.throwIfAborted();
    const {source,coordinate,bytes,kappa}=request;
    if(!(source instanceof Blob)||!Number.isSafeInteger(coordinate)||coordinate<0||
        !Number.isSafeInteger(bytes)||bytes<0||typeof kappa!=='string')
      throw Error('Unbound verification demand');
    let owner=snapshots.get(source);
    if(!owner)snapshots.set(source,owner=new Map());
    let job=owner.get(coordinate);
    if(job){
      const previous=job.proof??job.request;
      if(previous.bytes!==bytes||previous.kappa!==kappa)
        throw Error('Incompatible verification demand');
      if(job.proof)return Promise.resolve(job.proof);
    }else{
      job={request,owner,readers:new Set(),stop:new AbortController()};
      owner.set(coordinate,job);
      queued.add(job);
    }
    const reader=Promise.withResolvers();
    function retire(){
      if(!job.readers.delete(reader))return;
      if(!job.readers.size){
        if(owner.get(coordinate)===job)owner.delete(coordinate);
        queued.delete(job);
        job.stop.abort(signal.reason);
      }
      reader.reject(signal.reason);
    }
    job.readers.add(reader);
    signal?.addEventListener('abort',retire,{once:true});
    dispatch();
    return reader.promise.finally(()=>signal?.removeEventListener('abort',retire));
  };
}
