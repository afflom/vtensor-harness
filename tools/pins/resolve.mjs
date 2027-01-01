// Browser worker specialization. The build supplies the verified alphabet,
// producer projections and total capacity from the admitted catalog.
import {viewAddress} from '../../src/prism/transport.mjs';
import {payloadKappa} from '../../src/prism/payload.mjs';
import {equalKappa} from '../../src/prism/simd.mjs';

export function resolver({prefix,width,bytes},project){
  const stats={dictionaryBytes:0,dictionaryTransfers:0,dictionaryReuses:0,dictionarySelections:0};
  const digits=Array.from({length:1<<Uint8Array.BYTES_PER_ELEMENT*8},(_,i)=>i.toString(16).padStart(2,'0'));
  function leaf(table,ordinal){
    let key=prefix;
    for(let i=ordinal*width;i<(ordinal+1)*width;++i)key+=digits[table[i]];
    return key;
  }
  const frame=project(leaf,viewAddress);
  function open(response,name,base,stride){
    const {source,start,length,retention,table,seal,authority}=response;
    if(!(source instanceof Blob)||source.size!==length||start!==base||!length||length%stride||
       !Number.isSafeInteger(start+length)||!Number.isSafeInteger(retention)||retention<=0||
       authority!==stats.dictionaryTransfers||!(table instanceof Uint8Array)||
       !(table.buffer instanceof ArrayBuffer)||table.byteLength!==table.buffer.byteLength||
       table.byteLength!==length/stride*width||stats.dictionaryBytes+table.byteLength>bytes)
      throw Error('Invalid expert dictionary');
    const owned=new Uint8Array(table.buffer.transferToFixedLength());
    if(!equalKappa(seal,viewAddress(payloadKappa(owned),name,start,stride,'expert-catalog',length)))
      throw Error('Unbound expert dictionary');
    stats.dictionaryBytes+=owned.byteLength;
    stats.dictionaryTransfers++;
    return {source,start,length,retention,authority,table:owned,proofs:new Map()};
  }
  function select(generation,missing,name,stride,first){
    const {start,length,retention,table,authority}=generation;
    if(!missing.length||missing.length>retention)throw Error('Invalid expert selection');
    const frames=missing.map(offset=>{
      const ordinal=(offset-start)/stride;
      if(!Number.isSafeInteger(ordinal)||ordinal<0||ordinal>=length/stride)
        throw Error('Gather crosses tensor');
      return frame(table,ordinal,name,offset,stride);
    });
    stats.dictionarySelections++;
    if(!first)stats.dictionaryReuses++;
    return {frames,start,length,retention,receipt:{authority,offsets:missing}};
  }
  return {open,select,stats};
}
