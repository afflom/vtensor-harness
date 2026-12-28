// Compare every addressed expert interval with the prior guest. Exercise
// publication, then remove the source and change the entire activation.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {openTrunk} from './import-trunk.mjs';
import {readHeader} from '../src/prism/gguf.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {operands} from '../src/prism/operand-proofs.mjs';

const word=Float32Array.BYTES_PER_ELEMENT;
const align=n=>Math.ceil(n/word)*word;
function program(name){
  const bytes=readFileSync('dist/'+name+'-graph.wasm');
  return {address:kappa(bytes),api:new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports};
}
const reference=program('compiled'),candidate=program('ranked'),peer=program('ranked-grouped');
assert.notEqual(candidate.address,peer.address);
const catalog=operands.views[operands.images[reference.address].format];
const admitted=Object.entries(catalog).filter(([tag,v])=>candidate.api.rank_stride(+tag,v.lanes));
const tags=new Set(admitted.map(([tag])=>+tag));
const files=await openTrunk(readHeader,process.availableMemory());
try{
  const inputs=files.spec.operands.filter(w=>tags.has(w.format));
  assert.ok(inputs.length&&tags.size);
  const records=[],opening=files.stats();
  for(const w of inputs){
    const {shape:[width,rows,units],format}=w;
    const size=w.bytes/units;
    assert.ok(Number.isSafeInteger(size)&&size>0&&w.shape.length===3);
    function bind({api},ranked){
      const {memory}=api;
      const raw=api.__heap_base.value>>>0,activation=align(raw+size);
      const packet=activation+width*word,output=align(packet+api.input_bytes(format,width));
      const rank=output+word*rows,end=rank+(ranked?rows*api.rank_stride(format,width):0);
      assert.equal(api.row_bytes(format,width)*rows,size);
      if(end>memory.buffer.byteLength)memory.grow(Math.ceil((end-memory.buffer.byteLength)/(1<<16)));
      const data=new Uint8Array(memory.buffer,raw,size);
      const x=new Float32Array(memory.buffer,activation,width);
      const out=Buffer.from(memory.buffer,output,rows*word);
      return {data,out,view:Buffer.from(memory.buffer,rank,end-rank),step(id,changed){
        for(let j=0;j<x.length;j++)x[j]=((j+id+(changed?1:0))%width-width/2)/width;
        api.encode_into(format,width,activation,packet);
        if(ranked)api.rank_into(format,width,changed?0:raw,rank,rows,packet,output);
        else api.project_into(format,width,raw,rows,packet,output);
      }};
    }
    const a=bind(reference,false),b=bind(candidate,true),c=bind(peer,true);
    const digest=createHash('sha256');
    for(let id=0;id<units;id++){
      const data=files.read(w,id*size,size,a.data);
      assert.equal(data.byteLength,size);
      if(data.buffer!==a.data.buffer||data.byteOffset!==a.data.byteOffset)a.data.set(data);
      b.data.set(a.data);
      c.data.set(a.data);
      for(const changed of [false,true]){
        if(changed){
          b.data.fill(0);c.data.fill(0);
          // Exercise both cross-program reads, independently of the
          // placement and private data section of either guest.
          const tmp=Buffer.from(b.view);
          b.view.set(c.view);c.view.set(tmp);
        }
        a.step(id,changed);b.step(id,changed);c.step(id,changed);
        assert.ok(b.view.equals(c.view)&&c.out.equals(a.out),'Incompatible views '+w.name+' '+id);
        assert.ok(a.out.equals(b.out),'Projection mismatch '+w.name+' '+id);
        digest.update(a.out);
      }
    }
    records.push({address:w.address,format,width,rows,units,bytes:w.bytes,outputs:digest.digest('hex')});
    console.error(w.name,records.length,inputs.length);
  }
  const final=files.stats();
  const transportBytes=final.transportBytes-opening.transportBytes;
  const authenticationBytes=final.authenticationBytes-opening.authenticationBytes;
  assert.equal(records.reduce((n,r)=>n+r.units,0),final.verifiedLeaves-opening.verifiedLeaves);
  assert.equal(records.reduce((n,r)=>n+r.bytes,0),transportBytes-authenticationBytes);
  console.log(JSON.stringify({root:files.report.root,operands:files.report.operands,
    reference:reference.address,program:candidate.address,peer:peer.address,definitions:identity(admitted),
    driver:kappa(readFileSync(new URL(import.meta.url))),records,transportBytes,authenticationBytes},null,2));
}finally{files.close();}
