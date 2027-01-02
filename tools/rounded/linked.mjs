// Measure the actual hyper-connection entry, using the private export
// adapter without rewriting any code, data, imports or memory limits.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {expose} from '../rank-layout/image.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const word=Float32Array.BYTES_PER_ELEMENT,narrow=Uint16Array.BYTES_PER_ELEMENT;
const space=2**(narrow*8);

export function instance(file){
  const raw=readFileSync(file);
  const wat=execFileSync('bash',['tools/rounded/inspect.sh',file],{encoding:'utf8'});
  const entries=wat.trim().split('\n').map(line=>{
    const [name,index,div,rem,loops,calls]=line.split(' ');
    return [name,{index:+index,div:+div,rem:+rem,loops:+loops,calls:+calls}];
  });
  assert.equal(entries.length,2);
  const {prism_hyper:hyper,'prism_activations::ops::exponential':exp}=Object.fromEntries(entries);
  assert(hyper.calls>0&&exp);
  const probe=expose(raw,hyper.index),module=new WebAssembly.Module(probe);
  const imports={};
  for(const {module:host,name,kind,type} of WebAssembly.Module.imports(module)){
    assert(['memory','function'].includes(kind));
    (imports[host]??={})[name]=kind==='memory'?new WebAssembly.Memory(type):()=>{throw Error(name);};
  }
  const {prism_rank_row:call}=new WebAssembly.Instance(module,imports).exports;
  assert.equal(call.length,8);
  const memory=imports.env.memory,base=memory.buffer.byteLength;
  const weights=base+space*word;
  memory.grow(Math.ceil((weights+space*word-base)/(base/memory.grow(0))));
  function run(bf16){
    const ArrayType=bf16?Uint16Array:Float32Array;
    const values=new ArrayType(memory.buffer,base,space),gates=new ArrayType(memory.buffer,weights,space);
    const bytes=ArrayType.BYTES_PER_ELEMENT;
    let count=0;
    const bits=new Uint32Array(1),value=new Float32Array(bits.buffer);
    for(let i=0;i<space;i++){
      bits[0]=i*space;
      if(!Number.isFinite(value[0]))continue;
      gates[count]=bf16?i:value[0];
      value[0]=1;
      values[count]=bf16?bits[0]/space:value[0];
      count++;
    }
    const all=new Float32Array(count);
    const start=performance.now();
    for(let i=0;i<count;i++)all[i]=call(1,1,1,+bf16,base+i*bytes,bytes,weights+i*bytes,bytes);
    const elapsed=performance.now()-start;
    assert(all.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
    return {count,digest:sha(Buffer.from(all.buffer)),elapsed};
  }
  return {run,record:{module:sha(raw),size:raw.length,probe:sha(probe),hyper,exp}};
}
if(import.meta.main){
  const hosts=process.argv.slice(2).map(dir=>instance(join(dir,'esm/wasm/wllama.wasm')));
  assert.equal(hosts.length,2);
  const rows=[false,true].map(bf16=>{
    let result;
    const times=[[],[]];
    for(const i of [0,1,1,0]){
      const {elapsed,...value}=hosts[i].run(bf16);
      result??=value;
      assert.deepEqual(value,result);
      times[i].push(elapsed);
    }
    return {bf16,...result,times};
  });
  assert.equal(rows[0].digest,rows[1].digest);
  console.log(JSON.stringify({modules:hosts.map(h=>h.record),rows},null,2));
}
