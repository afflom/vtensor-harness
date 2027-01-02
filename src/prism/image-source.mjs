import {mountVolume} from './volume.mjs';

// Adapt a verified local placement to the release's immutable snapshot ABI.
// The URLs are provenance identifiers. They are never fetched here.
export async function imageSource(model,image,pin,metadata,signal){
  if(!image || image.size!==pin.volume.size || model.root!==pin.root)
    throw Error('Select the matching Prism image');
  const [catalog,headers]=await Promise.all(['catalog.json','headers.bin'].map(name=>metadata(name,signal)));
  const blobs=await mountVolume(model,image,catalog,headers,pin,signal);
  const files=model.shards.map(({url,bytes})=>Object.freeze({size:bytes,metadata:Object.freeze({originalURL:url})}));
  if(files.reduce((n,file)=>n+file.size,0)!==model.size)throw Error('Invalid model extent');
  return Object.freeze({url:model.url,size:model.size,files:Object.freeze(files),open:async()=>blobs.slice()});
}
