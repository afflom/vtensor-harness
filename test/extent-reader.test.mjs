import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,appendFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {zstdCompressSync} from 'node:zlib';
import {openExtents} from '../tools/extent-reader.mjs';
import {identity} from '../src/prism/intent.mjs';

function specimen(t){
  const dir=mkdtempSync(join(tmpdir(),'prism-extent-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const data=Buffer.from('A verified representation can cross frame boundaries.');
  const name='specimen',sha256=createHash('sha256').update(data).digest('hex');
  const files=[{name,size:data.length,sha256}];
  const parts=[data.subarray(0,7),data.subarray(7,25),data.subarray(25)];
  const frames=parts.map(b=>zstdCompressSync(b));
  const base=join(dir,name);
  writeFileSync(base+'.zst',Buffer.concat(frames));
  writeFileSync(base+'.map',frames.map((b,i)=>parts[i].length+' '+b.length).join('\n')+'\n');
  const s={sha256,offset:2,bytes:data.length-4};
  return {dir,files,base,frames,data,view:Object.freeze({...s,address:identity(s)})};
}

test('framed and flat storage authenticate to one coordinate and respect partial reads',t=>{
  const {dir,files,base,frames,data,view}=specimen(t);
  const expected=data.subarray(view.offset,view.offset+view.bytes);
  const packed=openExtents(files,dir);
  const result=Buffer.alloc(view.bytes);
  for(let i=0;i<result.length;i+=3){
    const dst=result.subarray(i,i+3);
    assert.equal(packed.read(view,i,dst.length,dst),dst);
  }
  assert.deepEqual(result,expected);
  assert.equal(packed.stats().frames,frames.length);
  assert.equal(packed.stats().transportBytes,Buffer.concat(frames).length);
  assert.throws(()=>packed.read(view,0,view.bytes+1),/extent/);
  assert.throws(()=>packed.read({...view,offset:0},0,1),/Unbound/);
  assert.throws(()=>{packed.layout()[0].frames[0].offset=1;},TypeError);
  appendFileSync(base+'.zst',Buffer.of(1));
  assert.throws(()=>packed.read(view,0,1),/Changed/);
  assert.equal(packed.signal.aborted,true);
  assert.throws(()=>packed.read(view,0,1),/abort/i);
  writeFileSync(base,data);
  assert.throws(()=>openExtents(files,dir),/exactly one/);
  rmSync(base+'.zst');
  const raw=openExtents(files,dir);
  try{
    assert.deepEqual(raw.read(view,0,view.bytes),expected);
    assert.equal(raw.stats().transportBytes,view.bytes);
  }finally{raw.close();}
});

test('reject inconsistent transport maps and changed contents before publication',t=>{
  const {dir,files,base}=specimen(t);
  assert.throws(()=>openExtents([{...files[0],sha256:'unverified'}],dir),/Incorrect decoded checkpoint/);
  appendFileSync(base+'.map','1 1\n');
  assert.throws(()=>openExtents(files,dir),/Excess frame/);
});
