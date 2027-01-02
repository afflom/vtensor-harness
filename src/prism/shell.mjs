// Host primitives for the compiled installation graph. Each unique record
// in the verified stream fans out to its manifest URLs. The decompressor's own
// output chunks delimit independent writes. Drain before requesting more.
async function unfold(response,records,write){
  const reader=response.body.pipeThrough(new DecompressionStream('gzip')).getReader();
  let chunk=new Uint8Array(),at=0;
  const writes=[];
  async function drain(){
    const done=await Promise.allSettled(writes.splice(0));
    for(const result of done)if(result.status==='rejected')throw result.reason;
  }
  try{
    for(const {size,names} of records){
      const data=new Uint8Array(size);
      let position=0;
      while(position<size){
        if(at===chunk.length){
          if(writes.length)await drain();
          const next=await reader.read();
          if(next.done)throw Error('Incomplete application image');
          chunk=next.value;
          at=0;
        }
        const count=Math.min(chunk.length-at,size-position);
        data.set(chunk.subarray(at,at+count),position);
        position+=count;
        at+=count;
      }
      for(const [url,type] of names){
        const body=new Response(data,{headers:{'Content-Type':type}});
        writes.push(Promise.resolve().then(()=>write(url,body)));
      }
    }
    await drain();
    if(at!==chunk.length||!(await reader.read()).done)throw Error('Unbound application bytes');
  }finally{
    try{await drain();}
    finally{
      try{await reader.cancel();}
      finally{reader.releaseLock();}
    }
  }
}

export async function installShell(plan,urls,cacheName,storage,load){
  const {direct,image,records}=plan;
  const remaining=new Set(urls);
  const absolute=path=>new URL(path,urls[0]).href;
  function accept(path){
    const url=absolute(path);
    if(!remaining.delete(url))throw Error('Unbound application resource');
    return url;
  }
  const requests=direct.map(({path,integrity})=>
    new Request(accept(path),{cache:'force-cache',integrity,mode:'same-origin',redirect:'error'}));
  for(const {names} of records)for(const [path] of names)accept(path);
  if(remaining.size)throw Error('Incomplete application manifest');
  const cache=await storage.open(cacheName);
  const restore=async()=>{
    const response=await load(new Request(absolute(image.path),{
      cache:'no-store',integrity:image.integrity,mode:'same-origin',redirect:'error'}));
    if(!response.ok)throw Error('Application image unavailable');
    await unfold(response,records,(path,data)=>cache.put(absolute(path),data));
  };
  const results=await Promise.allSettled([cache.addAll(requests),restore()]);
  for(const result of results)if(result.status==='rejected'){
    await storage.delete(cacheName);
    throw result.reason;
  }
}
