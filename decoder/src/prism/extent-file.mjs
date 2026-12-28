// One exclusive synchronous file handle per private grant, supplied by the
// host. Only the index is scanned on open. A root is delivered separately
// after flush. An index entry never authorizes a read by the graph.
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';

const encode=new TextEncoder(),decode=new TextDecoder('utf-8',{fatal:true});
const addressBytes=encode.encode(kappa(new Uint8Array())).length;
const headerBytes=addressBytes+BigUint64Array.BYTES_PER_ELEMENT;
const check=ok=>{if(!ok)throw Error('Invalid continuation file');};

export function extentFile(file,{scope,signal:grant,capacity,authorize}){
  const controller=new AbortController(),signal=AbortSignal.any([grant,controller.signal]);
  const index=new Map(),header=new Uint8Array(headerBytes);
  const view=new DataView(header.buffer);
  let tail=0,closed=false;
  function close(){
    if(closed)return;
    closed=true;
    signal.removeEventListener('abort',close);
    controller.abort();
    index.clear();
    file.close();
  }
  function active(){check(!closed&&!signal.aborted);}
  function move(method,data,start){
    for(let done=0;done<data.length;){
      active();
      const n=file[method](data.subarray(done),{at:start+done});
      check(Number.isSafeInteger(n)&&n>0&&n<=data.length-done);
      done+=n;
    }
  }
  try{
    active();
    signal.addEventListener('abort',close,{once:true});
    const size=file.getSize();
    check(Number.isSafeInteger(size)&&size>=0);
    while(tail<size){
      check(size-tail>=headerBytes);
      move('read',header,tail);
      const id=decode.decode(header.subarray(0,addressBytes));
      const bytes=Number(view.getBigUint64(addressBytes,true));
      const start=tail+headerBytes;
      check(isLabel(6,id)&&!index.has(id)&&Number.isSafeInteger(bytes)&&bytes<=size-start);
      index.set(id,{start,bytes});
      tail=start+bytes;
    }
  }catch(error){close();throw error;}
  function get(id,n){
    active();
    const entry=index.get(id);
    check(entry&&(n===undefined||entry.bytes===n));
    const bytes=new Uint8Array(entry.bytes);
    move('read',bytes,entry.start);
    return bytes;
  }
  function put(id,data){
    active();
    check(isLabel(6,id)&&data instanceof Uint8Array);
    if(index.has(id)){
      const current=get(id);
      check(current.length===data.length&&current.every((v,i)=>v===data[i]));
      return false;
    }
    header.set(encode.encode(id));
    view.setBigUint64(addressBytes,BigInt(data.length),true);
    const start=tail+headerBytes;
    check(Number.isSafeInteger(start+data.length));
    try{
      move('write',header,tail);
      move('write',data,start);
    }catch(error){
      try{file.truncate(tail);}finally{close();}
      throw error;
    }
    index.set(id,{start,bytes:data.length});
    tail=start+data.length;
    return true;
  }
  function flush(){active();file.flush();}
  return Object.freeze({lease:Object.freeze({scope,signal,capacity,authorize,get,put,flush}),close});
}
