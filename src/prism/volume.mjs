// The caller pins the catalog independently of the user-supplied file.
// Mounting grants views only. The published checkpoint verifier remains
// responsible for numerical bytes before any activation can consume them.
async function verified(blob,digest,signal){
  signal?.throwIfAborted();
  const data=await blob.arrayBuffer();
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  signal?.throwIfAborted();
  if(Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')!==digest)
    throw Error('Unbound volume metadata');
  return data;
}

export async function mountVolume(model,file,catalog,headers,pin,signal){
  if(!model.root||pin.root!==model.root||!(file instanceof Blob)||!(catalog instanceof Blob)||
     !(headers instanceof Blob)||catalog.size!==pin.catalogBytes||headers.size!==pin.headerBytes)
    throw Error('Invalid volume binding');
  const data=await verified(catalog,pin.catalog,signal);
  const plan=JSON.parse(new TextDecoder().decode(data));
  if(plan.volume.root!==model.root||file.size!==plan.volume.size||plan.headerBytes!==headers.size||
     plan.shards.length!==model.shards.length||plan.relation!==pin.relation)
    throw Error('Wrong model volume');
  const metadata=new Blob([await verified(headers,plan.headers,signal)]);
  let position=0;
  const blobs=plan.shards.map(({header,runs},i)=>{
    const parts=[metadata.slice(position,position+header)];
    position+=header;
    for(const [start,end] of runs)parts.push(file.slice(start,end));
    const blob=new Blob(parts);
    if(blob.size!==model.shards[i].bytes)throw Error('Incomplete volume');
    return blob;
  });
  if(position!==metadata.size)throw Error('Unconsumed metadata');
  signal?.throwIfAborted();
  return blobs;
}
