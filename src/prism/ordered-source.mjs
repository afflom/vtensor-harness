// File names select coordinates only. As for a volume grant, verifiedSnapshot
// must prove fixed extents and the worker must prove every selected leaf.
export function selectPlacement(plan,model,files,signal){
  if(plan.root!==model.root||plan.size!==model.size||plan.files.length!==model.shards.length)
    throw Error('Unbound source domain');
  const seen=new Map(),names=new Set(plan.files.map(f=>f.name));
  let root,image=false;
  for(const file of files){
    signal?.throwIfAborted();
    const [folder,...path]=file.webkitRelativePath.split('/');
    if(!folder||folder==='.'||folder==='..'||(root!==undefined&&folder!==root))
      throw Error('Choose one Prism browser folder');
    root=folder;
    const name=path.join('/');
    if(name==='prism.img'||name==='site/catalog.json'||name==='site/headers.bin')image=true;
    if(!names.has(name))continue;
    if(seen.has(name))throw Error('Duplicate ordered operand');
    seen.set(name,file);
  }
  if(image&&seen.size)throw Error('Ambiguous Prism placement');
  if(image)return {image:true};
  const blobs=plan.files.map(({name,size,url},i)=>{
    const file=seen.get(name),shard=model.shards[i];
    if(!(file instanceof Blob)||file.size!==size||size!==shard.bytes||url!==shard.url)
      throw Error('Missing or incompatible ordered operand: '+name);
    return file;
  });
  signal?.throwIfAborted();
  return {image:false,blobs};
}
