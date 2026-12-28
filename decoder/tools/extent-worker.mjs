// The parent supplies its independently trusted root after every reload.
import {evaluate} from './extent-evaluation.mjs';
const provider={
  origin:location.origin,
  async load(path){
    const response=await fetch(path);
    if(!response.ok)throw Error('Missing layer fixture');
    return new Uint8Array(await response.arrayBuffer());
  },
  async open(scope,create){
    const root=await navigator.storage.getDirectory();
    const file=await root.getFileHandle(scope.replace(':','-'),{create});
    return file.createSyncAccessHandle();
  }
};
self.onmessage=({data})=>evaluate(data,provider).then(result=>postMessage({result}),e=>postMessage({error:e.stack}));
