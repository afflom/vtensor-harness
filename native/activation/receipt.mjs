// Bind the receipt to the original file descriptor. The helper only returns
// length and digest. Node never buffers the stored checkpoint payload.
import {spawn} from 'node:child_process';
import {open,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {equalKappa} from '../../src/prism/simd.mjs';

export async function inspect(path,expected,signal,runtime){
  signal?.throwIfAborted();
  const file=await open(path,'r');
  try{
    const before=await file.stat({bigint:true});
    if(!before.isFile()||before.size!==BigInt(expected.bytes))throw Error('Unexpected checkpoint extent');
    signal?.throwIfAborted();
    const child=spawn(join(runtime,'bin','verify-stream'),[],{
      stdio:[file.fd,'pipe','ignore'],signal
    });
    const prefix=expected.kappa.slice(0,expected.kappa.indexOf(':')+1);
    const record=Buffer.alloc(Buffer.byteLength(expected.bytes+' '+expected.kappa.slice(prefix.length)+'\n'));
    let used=0,error;
    await new Promise((resolve,reject)=>{
      child.once('error',cause=>{error=cause;});
      child.stdout.once('error',cause=>{error=cause;child.kill();});
      child.stdout.on('data',block=>{
        if(block.length>record.length-used){
          error=Error('Excess checkpoint receipt');
          child.kill();
        }else used+=block.copy(record,used);
      });
      child.once('close',status=>{
        if(error)reject(error);
        else if(status!==0||used!==record.length)reject(Error('Missing checkpoint receipt'));
        else resolve();
      });
    });
    signal?.throwIfAborted();
    const observed=record.toString('utf8').match(/^(0|[1-9][0-9]*) ([0-9a-f]+)\n$/);
    if(!observed||Number(observed[1])!==expected.bytes||
        !equalKappa(prefix+observed[2],expected.kappa))throw Error('Checkpoint shard identity mismatch');
    const after=await stat(path,{bigint:true});
    for(const field of ['dev','ino','size','mtimeNs','ctimeNs'])
      if(before[field]!==after[field])throw Error('Checkpoint changed during admission');
    signal?.throwIfAborted();
    return {bytes:Number(observed[1]),kappa:prefix+observed[2]};
  }finally{await file.close();}
}
