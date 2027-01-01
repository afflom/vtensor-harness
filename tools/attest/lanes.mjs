// The activation owns the verifier instances. Each external lane can hold
// exactly the buffer transferred by the owner until it sends that buffer back.
export function lanes(source,read,spawn=url=>new Worker(url)){
  const free=new Set(),all=new Set();
  let failure,available=false;
  function close(error=Error('Verification scope closed')){
    failure??=error;
    for(const lane of all){
      lane.worker.terminate();
      lane.pending?.reject(failure);
      lane.pending=null;
    }
    free.clear();
    all.clear();
  }
  async function activate(width){
    if(failure||available||all.size||!Number.isSafeInteger(width)||width<1)
      throw Error('Missing verifier grant');
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    const ready=[];
    try{
      // One lane is already present in the executing tensor owner.
      for(let i=1;i<width;i++){
        const worker=spawn(url);
        const lane={worker,pending:Promise.withResolvers()};
        all.add(lane);
        ready.push(lane.pending.promise);
        worker.onerror=worker.onmessageerror=()=>close(Error('Verification lane failed'));
        worker.onmessage=({data})=>{
          const pending=lane.pending;
          if(!pending||data?.error||(!available&&data?.ready!==true)){
            close(Error(data?.error??'Unexpected verification reply'));
            return;
          }
          lane.pending=null;
          free.add(lane);
          pending.resolve(data);
        };
      }
      await Promise.all(ready);
      if(failure)throw failure;
      available=true;
    }catch(error){
      close(error);
      await Promise.allSettled(ready);
      throw error;
    }finally{URL.revokeObjectURL(url);}
  }
  async function consume(blob,key,verify){
    if(failure)throw failure;
    if(!available)throw Error('Verification not activated');
    if(!verify||!free.size)return read(blob,key,verify);
    const [lane]=free;
    free.delete(lane);
    const pending=lane.pending=Promise.withResolvers();
    try{lane.worker.postMessage({blob,key});}
    catch(error){close(error);}
    const value=await pending.promise;
    if(value.key!==key||!(value.bytes instanceof Uint8Array)||value.bytes.length!==blob.size||
       !Number.isSafeInteger(value.hashMicros)||value.hashMicros<0||
       !Number.isSafeInteger(value.readMicros)||value.readMicros<0){
      close(Error('Invalid verified extent'));
      throw failure;
    }
    return value;
  }
  return {activate,consume,close};
}
