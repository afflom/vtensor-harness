import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {inspect} from '../../native/activation/receipt.mjs';
import shape from '../../prism/verifier.json' with {type:'json'};
export async function probe(runtime){
  const root=await mkdtemp(join(tmpdir(),'prism-scan-'));
  try{
    const path=join(root,'extent');
    const lengths=[0,1,...[shape.stripe,shape.width,shape.bytes].flatMap(n=>[n-1,n,n+1])];
    for(const bytes of lengths){
      const data=Buffer.from(Uint8Array.from({length:bytes},(_,i)=>i));
      const proof={bytes,kappa:kappa(data)};
      await writeFile(path,data);
      const read=signal=>inspect(path,proof,signal,runtime);
      assert.deepEqual(await read(),proof);
      await assert.rejects(read(AbortSignal.abort()),{name:'AbortError'});
      if(bytes){
        data[bytes-1]^=1;
        await writeFile(path,data);
        await assert.rejects(read(),/identity mismatch/);
      }
      await writeFile(path,Buffer.alloc(bytes+1));
      await assert.rejects(read(),/Unexpected checkpoint extent/);
    }
    return lengths;
  }finally{await rm(root,{recursive:true});}
}
if(import.meta.main)console.log(await probe(process.argv[2]));
