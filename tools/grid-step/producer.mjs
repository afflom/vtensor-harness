// Resolve the actual linked Q8 producer and consumers, with no test
// exports. Poison every summary before the producer writes the block.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {lower} from './lower.mjs';
import {identity} from '../../src/prism/intent.mjs';

export function exercise(file){
  const {proof:{width,parts,groups,domains}}=lower();
  const n=width*parts.length*groups;
  const data=readFileSync(file);
  const mod=new WebAssembly.Module(data),imports={};
  for(const {module,name,kind,type} of WebAssembly.Module.imports(mod)){
    assert(['memory','function'].includes(kind));
    (imports[module]??={})[name]=kind==='memory'?new WebAssembly.Memory(type):()=>{throw Error(name);};
  }
  const table=new WebAssembly.Instance(mod,imports).exports.__indirect_function_table;
  const fns=new Map(Array.from({length:table.length},(_,i)=>table.get(i)).filter(Boolean).map(f=>[f.name,f]));
  const rows=execFileSync('bash',['-eo','pipefail','-c',
    'wasm-tools print "$1" | LC_ALL=C awk \'/^  \\(func / {active=($2 ~ /^\\$(quantize_row_q8_K|prism_(compact|iq3)_(xxs|s))$/)} active{print}\'','probe',file],
    {encoding:'utf8'});
  const functions={};
  for(const section of rows.trimEnd().split(/(?=^  \(func )/m)){
    const [,name,id]=section.match(/^  \(func \$(\w+) \(;(\d+);\)/);
    functions[name]=fns.get(id);
    assert(functions[name],name);
  }
  const memory=imports.env.memory,p=memory.buffer.byteLength;
  const word=Float32Array.BYTES_PER_ELEMENT;
  const stride=word+n+(n/width)*Int16Array.BYTES_PER_ELEMENT;
  const q=p+n*word,addresses=q+stride;
  const weights=addresses+parts.length*word,out=weights+n*word;
  memory.grow(1);
  const input=new Float32Array(memory.buffer,p,n),x=new Int8Array(memory.buffer,q+word,n);
  const sums=new Int16Array(memory.buffer,q+word+n,n/width);
  const scale=new Float32Array(memory.buffer,q,1);
  new Uint32Array(memory.buffer,addresses,parts.length).fill(q);
  const output=new Uint32Array(memory.buffer,out,parts.length);
  const bits=new Uint8Array(memory.buffer,weights,n*word);
  const poison=-(2**(Int16Array.BYTES_PER_ELEMENT*8-1));
  const results=[];
  let checked=0,blank=0;
  for(let pivot=0;pivot<=n;pivot++){
    if(pivot===n)input.fill(0);
    else{
      for(let j=0;j<n;j++)input[j]=(j-pivot)/n;
      input[pivot]=pivot%2?-1:1;
    }
    sums.fill(poison);
    functions.quantize_row_q8_K(p,q,BigInt(n));
    if(pivot===n){
      assert(scale[0]===0&&x.every(z=>z===0));
      blank=sums.filter(v=>v===poison).length;
    }else{
      assert(Number.isFinite(scale[0])&&scale[0]!==0);
      for(let i=0;i<sums.length;i++){
        const sum=x.subarray(i*width,(i+1)*width).reduce((a,b)=>a+b,0);
        assert.equal(sums[i],sum);
        checked++;
      }
    }
    for(const [index,suffix] of ['xxs','s'].entries()){
      assert(domains[index]);
      const half=Uint16Array.BYTES_PER_ELEMENT;
      const groupBytes=Uint32Array.BYTES_PER_ELEMENT;
      const entry=half+n/groupBytes+groups*(index?1+parts.length*half+1/parts.length:groupBytes);
      for(let j=half;j<entry;j++)bits[j]=pivot+j;
      new Uint16Array(memory.buffer,weights,1)[0]=0x3c00;
      for(const count of [1,parts.length]){
        const call=kind=>{
          output.fill(0x7fc00000);
          functions['prism_'+kind+'_'+suffix](n,entry,weights,addresses,stride,count,out,1);
          assert(new Float32Array(memory.buffer,out,count).every(Number.isFinite));
          return Array.from(output.subarray(0,count));
        };
        const expected=call('iq3');
        assert.deepEqual(call('compact'),expected);
        results.push(expected);
      }
    }
  }
  return {module:createHash('sha256').update(data).digest('hex'),linked:identity(rows),
    checked,blank,products:results.flat().length,digest:identity(results)};
}
if(import.meta.main)console.log(JSON.stringify(process.argv.slice(2).map(exercise),null,2));
