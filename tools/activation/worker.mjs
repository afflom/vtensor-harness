import {measure} from '../../src/prism/weights.mjs';
self.onmessage=async({data})=>{
  try{
    if(!(data instanceof Blob))throw Error('Missing snapshot');
    self.postMessage(await measure(data.stream(),data.size));
  }catch(error){self.postMessage({error:error.message});}
};
