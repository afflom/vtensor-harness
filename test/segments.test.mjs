import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {payloadReady,payloadKappa} from '../src/prism/payload.mjs';
import {derive,partition} from '../tools/segments/catalog.mjs';
import {cursor,bindRows,selectRows,projectRows} from '../tools/segments/views.mjs';
import {dictionary} from '../native/continuous/model.mjs';
import manifest from '../prism/segments/catalog.json' with {type:'json'};

const id=(name,offset,bytes,units)=>({name,address:name,offset,bytes,shape:[1,units]});
const selected=[id('A',1,14,7),id('B',18,9,3)];
const ranges=[[0,16],[18,30]];
const buffer=Uint8Array.from({length:30},(_,i)=>i);
function stream(a,b){return Readable.from(Array.from(buffer.subarray(a,b),n=>Uint8Array.of(n)));}
async function fixture(){
  await payloadReady;
  return derive(stream,ranges,selected,6,payloadKappa(Uint8Array.from([...buffer.slice(0,16),...buffer.slice(18)])));
}
test('both committed complements and all ordered groups come from the original verified stream',async()=>{
  const data=await fixture();
  assert.deepEqual(data.ranges,[[0,1],[15,16],[27,30]]);
  assert.equal(data.kappa,payloadKappa(Uint8Array.of(0,15,27,28,29)));
  const proofs=cursor(data,dictionary.width,0);
  for(const {name,offset,block,bytes} of data.segments){
    const proof=proofs.get(name);
    let n=0;
    for(let i=0;i<bytes;i+=block)assert.equal(proof.digest(n++),
      payloadKappa(buffer.subarray(offset+i,offset+Math.min(i+block,bytes))));
    assert.throws(()=>proof.digest(n));
    assert.throws(()=>proof.digest(-1));
  }
  assert.throws(()=>cursor({...data,leaves:data.leaves.slice(4)},dictionary.width,0));
  assert.throws(()=>partition(ranges,[id('moved',14,5,1)],6));
  assert.throws(()=>partition(ranges,[id('bad',1,3,2)],6));
  assert.throws(()=>partition(ranges,[selected[0],selected[0]],6));
  await assert.rejects(derive(stream,ranges,selected,6,data.kappa),/digest mismatch/);
});

test('rewritten row coordinates preserve payload order, final partial group, and separate output ownership',async()=>{
  const data=await fixture();
  const proofs=cursor(data,dictionary.width,1);
  const proof=bindRows(proofs,new Map(),1,'A',1,14,2,7);
  assert.throws(()=>bindRows(proofs,new Map(),1,'A',1,14,2,7));
  assert.throws(()=>bindRows(proofs,new Map(),0,'B',18,9,3,3));
  const start=11,tensor={start,end:start+proof.bytes,proof};
  const offsets=[start+12,start+2,start,start+4];
  const {runs,parts}=selectRows(tensor,offsets,2,6,k=>k===proof.digest(0));
  assert.deepEqual(runs.map(r=>[r.start,r.length,r.resident]),[[23,2,null],[11,6,proof.digest(0)]]);
  for(const {parts:[part]} of runs){
    const at=part.start-start+proof.offset;
    const bytes=buffer.slice(at,at+part.length);
    assert.equal(payloadKappa(bytes),part.expected);
    projectRows(part,bytes);
    bytes.fill(0);
  }
  for(const off of offsets)assert.deepEqual(parts.get(off).target,buffer.slice(off-start+1,off-start+3));
  for(const invalid of [[10],[12],[25],[11,11],[NaN]])
    assert.throws(()=>selectRows(tensor,invalid,2,6,()=>false));
  assert.throws(()=>selectRows(tensor,[11],2,5,()=>false));
});

test('all digest cursors agree with the compact compiled row index including Base64 boundary phases',()=>{
  for(const [i,table] of manifest.shards.entries()){
    const widths=cursor(table,dictionary.width,i);
    if(!widths.size)continue;
    const bytes=Buffer.from(table.leaves,'base64');
    let start=0;
    for(const proof of widths.values()){
      for(let j=0;j<Math.ceil(proof.bytes/proof.block);j++){
        const end=start+dictionary.width;
        assert.equal(proof.digest(j),'blake3:'+bytes.subarray(start,end).toString('hex'));
        start=end;
      }
    }
    assert.equal(start,bytes.length);
  }
});

test('balanced comparisons require the same prompt, outputs, workers and proof storage',async()=>{
  const {validate}=await import('../tools/segments/verify.mjs');
  const {default:inputs}=await import('../prism/segments/pairs.json',{with:{type:'json'}});
  const {default:proof}=await import('../prism/segments/lifecycle.json',{with:{type:'json'}});
  validate(inputs,proof);
  for(const field of ['workers','verifiedBytes','verificationBytes','loaderBytes']){
    const broken=structuredClone(inputs);
    broken[0][field]++;
    assert.throws(()=>validate(broken,proof));
  }
});
