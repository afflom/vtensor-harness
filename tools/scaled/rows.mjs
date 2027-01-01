// Invoke the table entries of the unmodified linked browser binaries in
// isolation. Imports trap. Only the initialization and pure row ABI run.
import {readFileSync} from 'node:fs';
import {open} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {blake3} from 'hash-wasm';
import assert from 'node:assert/strict';
import {checkpointHeaders} from '../checkpoint-headers.mjs';
import {filenames} from '../probe-browser.mjs';
import catalog from '../../prism/experts.json' with {type:'json'};
import {lower} from './lower.mjs';
import {coordinates} from '../interleave/lower.mjs';

const {proof}=lower();
const lanes=proof.groups*proof.lanes;
const strip=coordinates().bytes;
const word=Uint32Array.BYTES_PER_ELEMENT;
// GroupedQ8Block (GGML Q8_K): binary32 scale, signed byte codes and
// one signed halfword sum for each square sub-group.
const group=Math.sqrt(lanes);
const xstride=Float32Array.BYTES_PER_ELEMENT+lanes+group*Int16Array.BYTES_PER_ELEMENT;
const sha=b=>createHash('sha256').update(b).digest('hex');

async function operands(build){
  const headers=await checkpointHeaders(build),seen=new Set(),entries=[];
  const codecs=new Map([[21,'s'],[18,'xxs']]); // ggml_type
  for(const [i,{entries:items}] of catalog.shards.entries()){
    const {header}=headers[i];
    for(const {name,stride,start,leaves} of items){
      const {raw,offset}=header.tensors.find(t=>t.name===name);
      assert.equal(start,header.dataStart+offset);
      const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
      const rank=word*2+Number(view.getBigUint64(0,true));
      const count=view.getUint32(rank,true);
      const dims=Array.from({length:count},(_,a)=>Number(view.getBigUint64(rank+word+a*word*2,true)));
      const suffix=codecs.get(view.getUint32(rank+word+count*word*2,true));
      if(!suffix)continue;
      const [width,rows]=dims,key=[suffix,width,rows].join('/');
      if(seen.has(key))continue;
      seen.add(key);
      const file=await open(filenames[i]);
      const data=Buffer.alloc(stride);
      try{
        for(let pos=0;pos<data.length;){
          const {bytesRead}=await file.read(data,pos,data.length-pos,start+pos);
          assert(bytesRead);pos+=bytesRead;
        }
      }finally{await file.close();}
      const digest=await blake3(data);
      assert.equal(digest,Buffer.from(leaves,'base64').subarray(0,digest.length/2).toString('hex'));
      entries.push({suffix,width,rows,data,leaf:'blake3:'+digest});
    }
  }
  assert.deepEqual(new Set(entries.map(x=>x.suffix)),new Set(codecs.values()));
  return entries;
}
function provider(file){
  const raw=readFileSync(file),mod=new WebAssembly.Module(raw);
  const imports={};
  for(const {module,name,kind,type} of WebAssembly.Module.imports(mod)){
    assert(['memory','function'].includes(kind));
    (imports[module]??={})[name]=kind==='memory'?new WebAssembly.Memory(type):()=>{throw Error(name);};
  }
  const table=new WebAssembly.Instance(mod,imports).exports.__indirect_function_table;
  const calls=new Map(Array.from({length:table.length},(_,i)=>table.get(i)).filter(Boolean).map(fn=>[fn.name,fn]));
  const stats={},ops={};
  for(const line of execFileSync('bash',['tools/scaled/inspect.sh',file],{encoding:'utf8'}).trim().split('\n')){
    const [name,id,dot,mul,ext]=line.split(' ');
    stats[name]={dot:+dot,mul:+mul,ext:+ext};
    const fn=ops[name]=calls.get(id);
    assert.equal(fn.length,8);
  }
  return {stats,module:sha(raw),bind({suffix,width,rows,data}){
    const blocks=width/lanes,blockBytes=data.length/rows/blocks;
    assert(Number.isInteger(blocks)&&Number.isInteger(blockBytes));
    const memory=imports.env.memory;
    const base=memory.buffer.byteLength,addresses=base+data.length,inputs=addresses+word*strip;
    const output=inputs+strip*blocks*xstride;
    const bytes=output+word*strip*rows-base;
    const page=new WebAssembly.Memory({initial:1}).buffer.byteLength;
    memory.grow(Math.ceil(bytes/page));
    new Uint8Array(memory.buffer,base,data.length).set(data);
    const ptrs=new Uint32Array(memory.buffer,addresses,strip);
    for(let j=0;j<strip;j++){
      ptrs[j]=inputs+j*blocks*xstride;
      for(let b=0;b<blocks;b++){
        const p=ptrs[j]+b*xstride;
        new Float32Array(memory.buffer,p,1)[0]=(j+1)/(b+1);
        const x=new Int8Array(memory.buffer,p+word,lanes);
        const sums=new Int16Array(memory.buffer,p+word+lanes,group);
        for(let k=0;k<lanes;k++){
          x[k]=k+j+b;
          sums[Math.floor(k/group)]+=x[k];
        }
      }
    }
    return (count,kind)=>{
      const fn=ops['prism_'+kind+'_'+suffix];
      const values=new Float32Array(memory.buffer,output,count*rows);
      values.fill(NaN);
      const start=performance.now();
      for(let i=0;i<rows;i++)fn(width,blockBytes,base+i*blocks*blockBytes,addresses,xstride,count,output+i*word,rows);
      const ms=performance.now()-start;
      assert(values.every(Number.isFinite));
      return {ms,digest:sha(new Uint8Array(values.buffer,output,values.byteLength))};
    };
  }};
}
const [build,original,scaled]=process.argv.slice(2);
const providers=[original,scaled].map(provider);
const observations=[];
for(const operand of await operands(build)){
  const calls=providers.map(p=>p.bind(operand));
  const {suffix,width,rows,leaf}=operand;
  for(let columns=1;columns<=strip;columns++){
    const {digest}=calls[0](columns,'iq3');
    const times=[[],[]];
    for(const i of [1,0,0,1]){
      const result=calls[i](columns,'compact');
      assert.equal(result.digest,digest);
      times[i].push(result.ms);
    }
    observations.push({suffix,width,rows,leaf,columns,digest,times});
  }
}
console.log(JSON.stringify({providers:providers.map(({module,stats})=>({module,stats})),observations},null,2));
