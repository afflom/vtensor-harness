// The decoder fixture is a stream of little-endian lengths and UTF-8
// payloads. Keep framing distinct from lexical segmentation.
import assert from 'node:assert/strict';
import {scanner} from './partition-machine.mjs';

const width=Uint32Array.BYTES_PER_ELEMENT;
export function framing(machine){
  let frames=0,segments=0,bytes=0;
  async function* transform(input){
    let offset=0,frame=Buffer.allocUnsafe(width);
    for await(const chunk of input){
      let cursor=0;
      while(cursor<chunk.length){
        const next=offset<width?width:frame.length;
        const n=chunk.copy(frame,offset,cursor,cursor+next-offset);
        cursor+=n;offset+=n;
        if(offset===width&&frame.length===width){
          const size=frame.readUInt32LE();
          if(size){
            const body=Buffer.allocUnsafe(width+size);
            frame.copy(body);
            frame=body;
          }
        }
        if(offset!==frame.length)continue;
        const lengths=[];
        const stream=scanner(machine,text=>lengths.push(Buffer.byteLength(text)));
        // Exercise every possible single-byte cut, including partial
        // Unicode scalars. This is a differential test, not a feed size.
        for(let i=width;i<frame.length;i++)stream.push(frame.subarray(i,i+1));
        stream.finish();
        const proof=Buffer.allocUnsafe(width*(1+lengths.length));
        proof.writeUInt32LE(lengths.length);
        let consumed=width;
        for(const [i,size] of lengths.entries()){
          proof.writeUInt32LE(size,(i+1)*width);
          consumed+=size;
        }
        assert.equal(consumed,frame.length);
        segments+=lengths.length;frames++;bytes+=frame.length-width;
        yield Buffer.concat([frame,proof]);
        frame=Buffer.allocUnsafe(width);offset=0;
      }
    }
    assert.equal(offset,0,'truncated lexical fixture');
  }
  return {transform,report:()=>({frames,bytes,segments})};
}
