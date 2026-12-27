// Use the last complete route's first gate and up matrices as a repeatable
// arithmetic fixture. This is deliberately separate from live request timing.
import { readFileSync, readSync, openSync, closeSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import { filenames } from './probe-browser.mjs';
import model from '../prism/harness-model.json' with {type:'json'};
import catalog from '../prism/experts.json' with {type:'json'};
import sample from '../prism/route-sample.json' with {type:'json'};
import report from '../prism/representation-comparison.json' with {type:'json'};
import release from '../prism/qwen.json' with {type:'json'};

assert.equal(sample.weights,catalog.root);
assert.equal(sample.weights,report.weights);
const bytes=Buffer.from(catalog.root.split(':')[1],'hex').length;
const registry=new Map();
for(const [file,shard] of catalog.shards.entries()) {
  for(const {name,start,stride,leaves} of shard.entries) {
    const ids=Buffer.from(leaves,'base64');
    for(let i=0;i<ids.length;i+=bytes) {
      const id='blake3:'+ids.toString('hex',i,i+bytes);
      if(!registry.has(id)) registry.set(id,{file,name,start,stride,ordinal:i/bytes,id});
    }
  }
}
const records=Array.from(registry.values());
const [gate,up]=sample.groups.slice(-report.routed.tensors).slice(0,2)
    .map(row=>row.map(i=>records[i]));
const indices=gate.map(x=>x.ordinal);
assert.equal(indices.length,release.geometry.expert_used_count);
assert.deepEqual(indices,up.map(x=>x.ordinal));
const stride=gate[0].stride;
function read({file,name,start,stride:width,ordinal,id}) {
  assert.equal(stride,width);
  const data=Buffer.alloc(width);
  const fd=openSync(filenames[file],'r');
  try {
    assert.equal(readSync(fd,data,0,width,start+ordinal*width),width,name);
    assert.equal(kappa(data),id);
    return data;
  } finally {closeSync(fd);}
}
assert.ok(gate.every(x=>x.name===gate[0].name && x.name.includes('.ffn_gate_')));
assert.ok(up.every(x=>x.name===gate[0].name.replace('.ffn_gate_','.ffn_up_')));
const input=Buffer.concat([...gate,...up].map(read));
const exe='.local/products/measure-consequences';
mkdirSync('.local/products',{recursive:true});
const program='prism/products/disclosed.rs';
const library='.local/products/libdisclosed.rlib';
execFileSync('rustc',[program,'--edition=2021','-O','--crate-type=rlib','-o',library]);
execFileSync('rustc',['--extern','disclosed='+library,'tools/measure-consequences.rs','--edition=2021','-O','-o',exe]);
const result=JSON.parse(execFileSync(exe,[String(release.geometry.embedding_length),String(stride)],{input}));
console.log(JSON.stringify({modelKappa:model.modelKappa,weights:sample.weights,
  program:kappa(readFileSync(program)),
  source:'Last complete recorded decode route, first layer. Deterministic synthetic signed Q8 coordinates.',
  operands:[gate[0].name,up[0].name],indices,stride,...result},null,2));
