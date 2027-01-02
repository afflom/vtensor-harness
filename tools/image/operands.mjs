// A positional view of a pinned browser image for the linked row oracles.
// Node's file-backed Blob can narrow the size of a large image. Only the
// authenticated header is a Blob here. Payload offsets stay in file space.
import assert from 'node:assert/strict';
import {open} from 'node:fs/promises';
import {readFileSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};

export function imageOperands(folder,expected=pin,checkpoint=model){
  function metadata(name,bytes,digest){
    const path=join(folder,'site',name);
    assert.equal(statSync(path).size,bytes);
    const raw=readFileSync(path);
    assert.equal(createHash('sha256').update(raw).digest('hex'),digest);
    return raw;
  }
  const catalog=JSON.parse(metadata('catalog.json',expected.catalogBytes,expected.catalog));
  assert.deepEqual(catalog.volume,expected.volume);
  assert.equal(catalog.volume.root,checkpoint.root);
  assert.equal(catalog.relation,expected.relation);
  assert.equal(catalog.shards.length,checkpoint.shards.length);
  const data=metadata('headers.bin',expected.headerBytes,catalog.headers);
  let cursor=0;
  const shards=catalog.shards.map(({header,runs},i)=>{
    const prefix=new Blob([data.subarray(cursor,cursor+header)]);
    cursor+=header;
    let size=header;
    const spans=runs.map(([start,end])=>{
      const base=size;
      size+=end-start;
      return {base,offset:start-base,limit:size};
    });
    assert.equal(size,checkpoint.shards[i].bytes);
    // Read only an admitted expert range. The caller retains the original
    // leaf digest check before handing any of these bytes to the kernel.
    async function acquire(){
      const file=await open(join(folder,'prism.img'),'r');
      try{
        assert.equal((await file.stat()).size,expected.volume.size);
        return {
          close:()=>file.close(),
          read(buffer,offset,length,position){
            assert(Number.isSafeInteger(position)&&position>=header&&length>0&&length<=size-position);
            const run=spans.find(s=>position>=s.base&&position<s.limit);
            assert(run);
            return file.read(buffer,offset,Math.min(length,run.limit-position),position+run.offset);
          }
        };
      }catch(e){await file.close();throw e;}
    }
    return {prefix,size,acquire};
  });
  assert.equal(cursor,data.length);
  async function checkpointHeaders(build){
    const {readHeader}=await import(pathToFileURL(resolve(build,'check-gguf.mjs')));
    return Promise.all(shards.map(async({prefix,size})=>{
      const header=await readHeader(prefix);
      assert.equal(header.dataStart,prefix.size);
      return {header,size};
    }));
  }
  return {checkpointHeaders,shards};
}
