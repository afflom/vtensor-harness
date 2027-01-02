// One trusted logical verification establishes an equivalent physical
// stream for this placement. The source volume never supplies its own pin.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openSync,closeSync,fstatSync,lstatSync,readSync} from 'node:fs';
import {join} from 'node:path';
import {getDefaultHighWaterMark} from 'node:stream';
import {checkPackage} from '../image/check.mjs';
import {transferPlan} from '../image/transfer.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};

export function binding(expected,checkpoint){
  const {start,size,bytes}=expected.volume;
  const sources=checkpoint.shards.map(({bytes,sha256})=>({bytes,sha256}));
  return {key:identity({placement:expected,sources}),start,end:start+bytes,size};
}

export function seal(folder,expected=pin,checkpoint=model){
  const {start,end,size}=transferPlan(folder,expected,checkpoint);
  const key=binding(expected,checkpoint);
  assert.deepEqual({start,end,size},{start:key.start,end:key.end,size:key.size});
  const path=join(folder,'prism.img'),fd=openSync(path,'r');
  try{
    const snapshot=()=>{
      const pathStat=lstatSync(path,{bigint:true});
      const {dev,ino,size,mtimeNs,ctimeNs}=fstatSync(fd,{bigint:true});
      assert(pathStat.isFile()&&pathStat.ino===ino&&pathStat.dev===dev);
      return {dev,ino,size,mtimeNs,ctimeNs};
    };
    const before=snapshot();
    const result=checkPackage(folder,expected,checkpoint);
    const hash=createHash('sha256'),buf=Buffer.allocUnsafe(getDefaultHighWaterMark(false));
    for(let pos=start;pos<end;){
      const n=readSync(fd,buf,0,Math.min(buf.length,end-pos),pos);
      assert(n>0,'Short operand read');
      hash.update(buf.subarray(0,n));
      pos+=n;
    }
    assert.deepEqual(snapshot(),before,'Source changed');
    return {...key,sha256:hash.digest('hex'),result};
  }finally{closeSync(fd);}
}
if(import.meta.main){
  assert.equal(process.argv.length,4);
  writeRecord(process.argv[3],seal(process.argv[2]));
}
