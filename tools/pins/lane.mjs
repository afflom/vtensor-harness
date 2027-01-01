// A lane owns one transferable buffer at a time. Its only capability is
// the same checked SIMD payload program used by the admitting worker.
import {payloadKappa,payloadReady} from '../../src/prism/payload.mjs';

self.onmessage=async({data:{bytes,id}})=>{
  try{
    await payloadReady;
    const start=performance.now();
    const payload=payloadKappa(bytes);
    const micros=Math.round((performance.now()-start)*1000);
    self.postMessage({id,payload,bytes,micros},[bytes.buffer]);
  }catch(error){
    self.postMessage({id,error:String(error)});
  }
};
