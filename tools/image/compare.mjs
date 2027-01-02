// Use the source encoder as a streaming oracle for an existing volume.
// Matching physical ranges need no new materialization.
import {readFileSync,openSync,readSync,closeSync,fstatSync} from 'node:fs';
import {getDefaultHighWaterMark} from 'node:stream';
import {join,basename} from 'node:path';
import assert from 'node:assert/strict';
import {project,placement} from './encode.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};

export function compare(layout,sources,folder,expected=pin,checkpoint=model){
  const fd=openSync(join(folder,'prism.img'),'r');
  try{
    const before=fstatSync(fd,{bigint:true});
    assert(before.isFile()&&before.size===BigInt(expected.volume.size));
    const scratch=Buffer.allocUnsafe(getDefaultHighWaterMark(false));
    let compared=0;
    const {catalog,headers}=project(layout,sources,(offset,range)=>{
      for(let i=0;i<range.length;){
        const n=readSync(fd,scratch,0,Math.min(range.length-i,scratch.length),offset+i);
        assert(n>0,'Short volume read');
        assert(scratch.subarray(0,n).equals(range.subarray(i,i+n)),'Different operand at '+(offset+i));
        i+=n;
        compared+=n;
      }
    },expected,checkpoint);
    assert.equal(compared,expected.volume.bytes);
    assert(catalog.equals(readFileSync(join(folder,'site/catalog.json'))),'Different placement');
    assert(headers.equals(readFileSync(join(folder,'site/headers.bin'))),'Different headers');
    const after=fstatSync(fd,{bigint:true});
    for(const k of ['size','ctimeNs','mtimeNs'])assert.equal(after[k],before[k]);
    return {root:expected.root,layout:expected.volume.layout,catalog:expected.catalog,
      operandBytes:compared,metadataBytes:catalog.length+headers.length,logicalBytes:headers.length+compared,
      sourceDigests:checkpoint.shards.map(s=>s.sha256)};
  }finally{closeSync(fd);}
}
if(import.meta.main){
  assert.equal(process.argv.length,4,'Usage: compare.mjs CHECKPOINT_DIR MODEL_FOLDER');
  const [source,folder]=process.argv.slice(2);
  const files=model.shards.map(s=>join(source,basename(new URL(s.url).pathname)));
  console.log(JSON.stringify(compare(placement(),files,folder),null,2));
}
