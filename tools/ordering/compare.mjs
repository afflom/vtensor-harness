import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir,availableParallelism} from 'node:os';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import trunk from '../../prism/trunk.json' with {type:'json'};
import control from '../../prism/coordinates/result.json' with {type:'json'};

export const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
export const fixture='tools/ordering/check.cpp';
const {expert,slot,layers,predictions,attention,compression}=trunk.parameters;
const group=new Set(compression.slice(0,layers-predictions).filter(Boolean));
const prompt=control.cold.runs[0].work.prefill;
export const shapes=[
  ...[1,prompt].map(rows=>({width:expert,count:slot,rows,view:true})),
  ...Array.from(group,g=>({width:attention.top,count:attention.top/g,rows:1,view:false})),
  {width:expert,count:expert,rows:1,view:false},
  {width:expert,count:1,rows:prompt,view:false}
];
export const calls=layers-predictions;
export const sequence=['prior','current','current','prior'];

function run(root,prior,current){
  const dir=mkdtempSync(join(tmpdir(),'prism-ordered-'));
  try{
    const threads=availableParallelism(),bin=join(dir,'compare'),lib=resolve(root,'build/bin');
    execFileSync('c++',['-O2','-std=c++17','-I'+resolve(root,'llama.cpp/ggml/include'),
      fixture,'-L'+lib,'-Wl,-rpath,'+lib,'-lggml','-lggml-base','-o',bin]);
    const measure=threads=>shapes.map(shape=>{
      const {width,count,rows,view}=shape;
      let reference;
      const samples=sequence.map(provider=>{
        const path=provider==='prior'?prior:current;
        const full=view && provider==='prior';
        const bytes=rows*count*Int32Array.BYTES_PER_ELEMENT;
        const tick=BigInt64Array.BYTES_PER_ELEMENT;
        const total=(bytes+tick)*calls;
        const buf=execFileSync(bin,[resolve(path),threads,width,count,rows,Number(full),calls].map(String),
          {maxBuffer:Math.max(total,1024**2),stdio:['ignore','pipe','pipe']});
        assert.equal(buf.length,total);
        const ns=[],values=[];
        for(let offset=0;offset<buf.length;offset+=bytes+tick){
          ns.push(Number(buf.readBigInt64LE(offset)));
          values.push(buf.subarray(offset+tick,offset+tick+bytes));
        }
        const result=Buffer.concat(values);
        reference??=result;
        assert(reference.equals(result),'rank order changed');
        return {provider,ns,outputBytes:rows*(full?width:count)*Int32Array.BYTES_PER_ELEMENT};
      });
      return {...shape,indices:kappa(reference),samples};
    });
    return {prior:hash(prior),current:hash(current),threads,fixture:hash(fixture),cases:measure(threads),serial:measure(1)};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main)console.log(JSON.stringify(run(...process.argv.slice(2)),null,2));
