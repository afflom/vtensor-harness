import {imageSource} from './image-source.mjs';

// A folder selection is a one-page grant. Keep only the three inputs of
// the volume relation. No application code from the folder is executed.
export async function packageSource(model,files,pin,signal){
  const inputs=new Map([['prism.img',null],['site/catalog.json',null],['site/headers.bin',null]]);
  let root;
  for(const file of files){
    signal?.throwIfAborted();
    const [folder,...path]=file.webkitRelativePath.split('/');
    if(!folder||folder==='.'||folder==='..'||(root!==undefined&&folder!==root))
      throw Error('Choose one Prism browser folder');
    root=folder;
    const name=path.join('/');
    if(!inputs.has(name))continue;
    if(inputs.get(name))throw Error('Duplicate Prism image input');
    inputs.set(name,file);
  }
  for(const [name,file] of inputs)if(!file)throw Error('Choose the Prism browser folder containing '+name);
  return imageSource(model,inputs.get('prism.img'),pin,name=>inputs.get('site/'+name),signal);
}
