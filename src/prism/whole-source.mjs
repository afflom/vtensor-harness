// One picker grant. Resolve only a complete, unambiguous representation.
// No authority or proof is inferred from a file name or a previous open.
export function bindFolder(layout,eligible,volume){
  const names=new Set(layout.slots.map(s=>s.name));
  const image=new Set(['prism.img','site/catalog.json','site/headers.bin']);
  for(const name of names)if(image.has(name))throw Error('Ambiguous folder coordinates');
  return async function open(model,files,pin,signal){
    signal?.throwIfAborted();
    if(!model.root||layout.root!==model.root||pin.root!==model.root||
       model.shards.length!==layout.slots.length)throw Error('Wrong folder binding');
    let root;
    const local=new Map(),shared=[];
    for(const file of files){
      const [top,...parts]=file.webkitRelativePath.split('/');
      if(!top||top==='.'||top==='..'||(root!==undefined&&root!==top)||
         !parts.length||parts.some(p=>!p||p==='.'||p==='..'))throw Error('Choose one Prism browser folder');
      root=top;
      const name=parts.join('/');
      if(image.has(name))shared.push(file);
      if(!names.has(name))continue;
      if(local.has(name))throw Error('Duplicate Prism source');
      local.set(name,file);
    }
    if(shared.length&&local.size)throw Error('Ambiguous Prism representations');
    if(shared.length){
      const source=await volume(model,shared,pin,signal);
      return {source,metadataBytes:pin.headerBytes+pin.catalogBytes};
    }
    const blobs=layout.slots.map((slot,i)=>{
      const file=local.get(slot.name),shard=model.shards[i];
      if(!(file instanceof Blob)||slot.bytes!==shard.bytes||!eligible(slot,shard,file))
        throw Error('Missing or mismatched source '+slot.name);
      return file;
    });
    const descriptors=model.shards.map(({url,bytes})=>Object.freeze({size:bytes,metadata:Object.freeze({originalURL:url})}));
    if(descriptors.reduce((sum,d)=>sum+d.size,0)!==model.size)throw Error('Invalid model extent');
    signal?.throwIfAborted();
    const source=Object.freeze({url:model.url,size:model.size,files:Object.freeze(descriptors),open:async()=>blobs.slice()});
    return {source,metadataBytes:0};
  };
}
