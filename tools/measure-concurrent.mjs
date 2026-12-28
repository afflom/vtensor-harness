// Numerical experiment only. Arguments are causal route indices from the
// end of the recorded stream. Use only complete selections at one layer.
import {openSync,readSync,closeSync,readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {filenames} from './probe-browser.mjs';
import catalog from '../prism/experts.json' with {type:'json'};
import sample from '../prism/route-sample.json' with {type:'json'};
import report from '../prism/representation-comparison.json' with {type:'json'};
import release from '../prism/qwen.json' with {type:'json'};
import {modelKappa} from '../src/prism/admission.mjs';
assert.equal(sample.weights,catalog.root);
assert.equal(sample.weights,report.weights);
const size=Buffer.from(sample.weights.split(':')[1],'hex').length;
const records=new Map();
for(const [file,shard] of catalog.shards.entries())for(const {name,start,stride,leaves} of shard.entries){
  const ids=Buffer.from(leaves,'base64');
  for(let i=0;i<ids.length;i+=size){
    const key='blake3:'+ids.toString('hex',i,i+size);
    if(!records.has(key))records.set(key,{key,file,name,start,stride,ordinal:i/size});
  }
}
const inventory=[...records.values()];
const routes=process.argv.slice(2).map(Number);
assert.ok(routes.length&&routes.every(i=>Number.isSafeInteger(i)&&i>0));
const selected=new Map(),matrices=[];
const indices=routes.map(i=>{
  const start=sample.groups.length-report.routed.tensors*i;
  assert.ok(start>=0);
  const [gate,up]=sample.groups.slice(start).map(row=>row.map(j=>inventory[j]));
  assert.equal(gate.length,release.geometry.expert_used_count);
  assert.deepEqual(gate.map(x=>x.ordinal),up.map(x=>x.ordinal));
  assert.ok(gate.every(x=>x.name===gate[0].name&&x.name.includes('.ffn_gate_')));
  assert.ok(up.every(x=>x.name===gate[0].name.replace('.ffn_gate_','.ffn_up_')));
  return [...gate,...up].map(({key,file,start,ordinal,stride})=>{
    if(!selected.has(key)){
      const bytes=Buffer.alloc(stride);
      const fd=openSync(filenames[file],'r');
      try{assert.equal(readSync(fd,bytes,0,stride,start+ordinal*stride),stride);}
      finally{closeSync(fd);}
      assert.equal(kappa(bytes),key);
      selected.set(key,matrices.length);
      matrices.push(bytes);
    }
    return selected.get(key);
  }).join(',');
});
const stride=matrices[0].length;
assert.ok(matrices.every(w=>w.length===stride));
const dir=mkdtempSync(join(tmpdir(),'prism-demand-'));
try{
  const exe=join(dir,'benchmark');
  const flags=['--edition=2021','-O','-L',dir];
  const library=name=>join(dir,'lib'+name+'.rlib');
  const src=name=>'prism/products/'+name+'.rs';
  const arg=name=>['--extern',name+'='+library(name)];
  execFileSync('rustc',[src('disclosed'),...flags,'--crate-type=rlib','-o',library('disclosed')]);
  execFileSync('rustc',[src('concurrent'),...flags,'--crate-type=rlib',...arg('disclosed'),'-o',library('concurrent')]);
  execFileSync('rustc',['tools/measure-concurrent.rs',...flags,...arg('disclosed'),...arg('concurrent'),'-o',exe]);
  const observation=JSON.parse(execFileSync(exe,[String(release.geometry.embedding_length),String(stride),...indices],
    {input:Buffer.concat(matrices)}));
  assert.equal(observation.distinct,matrices.length);
  console.log(JSON.stringify({modelKappa,weights:sample.weights,program:kappa(readFileSync(src('concurrent'))),
    routes,coordinates:[...selected.keys()],observation},null,2));
}finally{rmSync(dir,{recursive:true});}
