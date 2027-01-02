// Prove the full mapping without allocating a duplicate production image.
// Exercise the same response-body stream interface using the pinned files.
import assert from 'node:assert/strict';
import {basename,join} from 'node:path';
import {createReadStream,openSync,closeSync,readSync,fstatSync,readFileSync} from 'node:fs';
import {Readable,getDefaultHighWaterMark} from 'node:stream';
import {placement} from './encode.mjs';
import {projectStream} from './stream.mjs';
import model from '../../prism/qwen.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};
import original from '../../prism/offline/project.json' with {type:'json'};

export async function compareStream(dir,folder){
  const source=({url})=>Readable.toWeb(createReadStream(join(dir,basename(new URL(url).pathname))),
    {strategy:{size:chunk=>chunk.byteLength,highWaterMark:getDefaultHighWaterMark(false)}});
  const scratch=Buffer.allocUnsafe(getDefaultHighWaterMark(false));
  let operandBytes=0;
  const fd=openSync(join(folder,'prism.img'),'r');
  try{
    const before=fstatSync(fd,{bigint:true});
    assert(before.isFile()&&before.size===BigInt(pin.volume.size));
    const {catalog,headers}=await projectStream(placement(),source,(offset,range)=>{
      for(let pos=0;pos<range.length;){
        const count=readSync(fd,scratch,0,Math.min(range.length-pos,scratch.length),offset+pos);
        assert(count>0&&scratch.subarray(0,count).equals(range.subarray(pos,pos+count)),
          'Different operand at '+(offset+pos));
        operandBytes+=count;
        pos+=count;
      }
    });
    const after=fstatSync(fd,{bigint:true});
    for(const key of ['size','ctimeNs','mtimeNs'])assert.equal(after[key],before[key]);
    assert(headers.equals(readFileSync(join(folder,'site/headers.bin'))),'Different headers');
    assert(catalog.equals(readFileSync(join(folder,'site/catalog.json'))),'Different catalog');
    const result={root:model.root,layout:pin.volume.layout,catalog:pin.catalog,
      operandBytes,metadataBytes:headers.length+catalog.length,logicalBytes:headers.length+operandBytes,
      sourceDigests:model.shards.map(s=>s.sha256)};
    assert.deepEqual(result,original);
    return result;
  }finally{closeSync(fd);}
}
if(import.meta.main){
  assert.equal(process.argv.length,4,'Usage: node tools/image/stream-check.mjs CHECKPOINT_DIR MODEL_FOLDER');
  console.log(JSON.stringify(await compareStream(...process.argv.slice(2)),null,2));
}
