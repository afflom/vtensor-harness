// Bind the released inspector to the dense visitors and immutable volume.
// Whole matrices are measured with one consumer. Sweep all live widths
// and the first spill on one row of every distinct shape.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createHash} from 'node:crypto';
import {imageOperands} from '../image/operands.mjs';
import {GGML_TYPES} from '../../src/packer/gguf-uorc-packer.mjs';
import {replace} from '../ready/lower.mjs';
import {derive} from './lower.mjs';
import {coordinates} from '../interleave/lower.mjs';
import {join} from 'node:path';

const families=derive().families.map(f=>f.name);
const strip=coordinates().bytes;
async function* shapes(build,folder){
  const {checkpointHeaders,shards}=imageOperands(folder);
  const headers=await checkpointHeaders(build),seen=new Set();
  for(const [i,{header}] of headers.entries()){
    for(const {raw,offset} of header.tensors){
      const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
      const rank=8+Number(view.getBigUint64(0,true)),count=view.getUint32(rank,true);
      const dims=Array.from({length:count},(_,j)=>Number(view.getBigUint64(rank+4+8*j,true)));
      const type=GGML_TYPES[view.getUint32(rank+4+8*count,true)];
      if(!type)continue;
      const suffix='prism_'+type.name.toLowerCase();
      if(!families.includes(suffix))continue;
      const [width,rows]=dims,key=[suffix,width,rows].join('/');
      if(seen.has(key))continue;
      seen.add(key);
      assert(Number.isSafeInteger(rows)&&rows>0&&width%type.blockElements===0);
      const data=Buffer.alloc(rows*(width/type.blockElements)*type.superBlockBytes);
      const file=await shards[i].acquire();
      try{
        for(let pos=0;pos<data.length;){
          const {bytesRead}=await file.read(data,pos,data.length-pos,header.dataStart+offset+pos);
          assert(bytesRead>0);
          pos+=bytesRead;
        }
      }finally{await file.close();}
      yield {width,rows,suffix,data,bytes:type.superBlockBytes,
        leaf:createHash('sha256').update(data).digest('hex')};
    }
  }
}

const target=new URL('../scaled/rows.mjs',import.meta.url);
const hooks=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==target.href)return r;
  let s=Buffer.from(r.source).toString();
  s=s.slice(0,s.indexOf('const [build,original,scaled]'));
  s=s.slice(0,s.indexOf('async function operands('))+s.slice(s.indexOf('function provider('));
  s=replace(s,'addresses=base+data.length','addresses=base+Math.ceil(data.length/word)*word');
  s=replace(s,'function provider(file)','export function provider(file)');
  s=replace(s,'const strip=coordinates().bytes;', 'const strip=coordinates().bytes+1;');
  s=replace(s,'tools/scaled/inspect.sh','tools/coefficient-grant/inspect.sh');
  s=replace(s,'dot:+dot,mul:+mul,ext:+ext','dot:+dot,copies:+mul,shuffles:+ext');
  s=replace(s,"ops['prism_'+kind+'_'+suffix]",'ops[suffix]');
  return {...r,source:s};
}});
const {provider}=await import(target).finally(()=>hooks.deregister());
const [work,folder]=process.argv.slice(2);
const modules=['control','candidate'].map(arm=>provider(join(work,arm,'esm/wasm/wllama.wasm')));
for(const p of modules)assert.deepEqual(Object.keys(p.stats).sort(),families.toSorted());
const records=[];
for await(const shape of shapes(join(work,'control'),folder)){
  const {data,rows,width,suffix,leaf,bytes}=shape;
  const one={...shape,rows:1,data:data.subarray(0,data.length/rows)};
  const small=modules.map(m=>m.bind(one));
  const widths=[];
  for(let count=1;count<=strip+1;count++){
    const [a,b]=small.map(run=>run(count));
    assert.equal(a.digest,b.digest);
    widths.push(a.digest);
  }
  const calls=modules.map(m=>m.bind(shape));
  const times=[[],[]];
  let digest;
  for(const arm of [0,1,1,0]){
    const result=calls[arm](1);
    digest??=result.digest;
    assert.equal(result.digest,digest);
    times[arm].push(result.ms);
  }
  records.push({width,rows,suffix,leaf,bytes,widths,digest,times});
}
assert.deepEqual(new Set(records.map(v=>v.suffix)),new Set(families));
console.log(JSON.stringify({modules:modules.map(({stats,module})=>({stats,module})),records},null,2));
