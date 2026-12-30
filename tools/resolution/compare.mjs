// Run outside the model service. No private KV or prompt data is required.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {availableParallelism,tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import trunk from '../../prism/trunk.json' with {type:'json'};
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
const [root,prior,current,keys]=process.argv.slice(2);
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const threads=availableParallelism();
const {idx,idxHeads,top}=trunk.parameters.attention;
const trials=[
  [idx,idxHeads,Number(keys),1,1],
  [idx,idxHeads,top+1,idxHeads+1,1],
  [idx+1,idxHeads+1,threads+1,3,2],
  [idx,idxHeads,1,1,1]
];
const tmp=mkdtempSync(join(tmpdir(),'prism-index-'));
try{
  const check=join(tmp,'check'),output=join(tmp,'scores'),lib=resolve(root,'build/bin');
  execFileSync('c++',['-O2','-std=c++17','-I'+resolve(root,'llama.cpp/ggml/include'),
    'tools/resolution/check.cpp','-L'+lib,'-Wl,-rpath,'+lib,'-lggml','-lggml-base','-o',check]);
  const cases=trials.map(shape=>{
    const calls=trunk.parameters.compression.slice(0,trunk.parameters.layers-trunk.parameters.predictions)
      .filter(n=>n>0).length;
    const [width,heads,columns,tokens,streams]=shape;
    assert(shape.every(v=>Number.isSafeInteger(v)&&v>0));
    const samples=[];
    let reference;
    for(const [name,path,team] of [['prior',prior,threads],['current',current,threads],
      ['current',current,threads],['prior',prior,threads],['current',current,1]]){
      const ns=execFileSync(check,[resolve(path),team,...shape,calls,output].map(String),
        {encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim().split('\n').map(Number);
      assert.equal(ns.length,calls);
      const data=readFileSync(output);
      assert.equal(data.length,Float32Array.BYTES_PER_ELEMENT*columns*tokens*streams*calls);
      reference??=data;
      assert(data.equals(reference),'index output differs');
      samples.push({name,team,ns});
    }
    return {width,heads,columns,tokens,streams,calls,scores:kappa(reference),samples};
  });
  console.log(JSON.stringify({prior:sha(prior),current:sha(current),threads,cases},null,2));
}finally{rmSync(tmp,{recursive:true,force:true});}
