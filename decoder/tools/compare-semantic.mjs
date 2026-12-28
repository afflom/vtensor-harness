// Join two independent executions by causal position and logical layer.
// Every expected boundary must exist exactly once, with identical bits.
import {readFileSync,openSync,readSync,closeSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import profile from '../prism/trunk.json' with {type:'json'};
import native from '../prism/trunk-native.json' with {type:'json'};
import prefix from '../prism/provider-trajectory.json' with {type:'json'};

const [dir,trace]=process.argv.slice(2);
const report=JSON.parse(readFileSync(join(dir,'prism.json')));
const lines=path=>readFileSync(path,'utf8').trim().split('\n');
const read=(file,offset,bytes)=>{
  const data=Buffer.alloc(bytes);
  assert.equal(readSync(file,data,0,bytes,offset),bytes);
  return data;
};
const insert=(map,key,value)=>{
  assert.ok(!map.has(key),'Duplicate '+key);
  map.set(key,value);
};
const oracle=new Map(),observed=new Map();
for(const line of lines(join(trace,'operations.txt'))){
  const m=/^(\d+) (\d+) (\w+) "(\w+)-(\d+)" (\d+)/.exec(line);
  if(!m)continue;
  const [,p,s,,name,l,n]=m;
  insert(oracle,[p,l,name].join(),{offset:Number(s),words:Number(n)});
}
for(const line of lines(join(dir,'prism.ndjson'))){
  const item=JSON.parse(line);
  insert(observed,[item.position,item.stage,item.label].join(),item);
}
const {parameters:cfg,layout}=profile;
const stages=new Map(layout.map(({prefix},stage)=>[prefix,stage]));
const src=openSync(join(trace,'values.bin'),'r'),dest=openSync(join(dir,'prism.bin'),'r');
const comparisons=[];
assert.equal(native.weights,profile.root);
assert.equal(report.steps.length,native.rows.length);
assert.deepEqual(report.steps.slice(0,prefix.tokens.length).map(s=>s.input),prefix.tokens);
try{
  for(const [p,step] of report.steps.entries()){
    assert.equal(step.input,native.rows[p].input);
    assert.equal(step.token,native.rows[p].native);
    assert.equal(step.predecessor,report.steps[p-1]?.successor??null);
    const samples=[];
    let words=0;
    for(let l=0;l<cfg.layers-cfg.predictions;l++){
      const stage=stages.get('blk.'+l+'.');
      assert.ok(Number.isSafeInteger(stage));
      const expected={hc_combine:'hc_attn.residual',l_last:'hc_ffn.residual'};
      if(cfg.recurrent[l])expected.new_state='memory';
      else{
        Object.assign(expected,{Qcur:'query.rotary',Kcur:'key.rotary',Vcur:'value',attn_pregate:'attention'});
        if(cfg.compression[l])expected.indexer_q='index.rotary';
      }
      for(const [name,label] of Object.entries(expected)){
        const key=[p,l,name].join(),ref=oracle.get(key),row=observed.get([p,stage,label].join());
        assert.ok(ref&&row,key);
        oracle.delete(key);
        assert.equal(row.words,ref.words);
        assert.equal(row.bytes,row.words*Float32Array.BYTES_PER_ELEMENT);
        const bytes=read(src,ref.offset,row.bytes);
        assert.ok(bytes.equals(read(dest,row.offset,row.bytes)),key);
        samples.push([l,name,row.words,kappa(bytes)]);
        words+=row.words;
      }
    }
    const logits=readFileSync(join(trace,'logits.'+p));
    assert.equal(kappa(logits),step.scores);
    const scores=observed.get([p,layout.length-2,'output'].join());
    assert.equal(logits.length,scores.bytes);
    assert.ok(logits.equals(read(dest,scores.offset,scores.bytes)));
    comparisons.push({position:p,tensors:samples.length,words,root:identity(samples),logits:scores.words});
  }
  assert.equal(oracle.size,0);
}finally{closeSync(src);closeSync(dest);}
const sources=Object.fromEntries(['trace-trunk.cpp','trace-prism.mjs','compare-semantic.mjs']
  .map(file=>[file,kappa(readFileSync(new URL(file,import.meta.url)))]));
console.log(JSON.stringify({...report,tokens:prefix.tokens,native:identity(native),sources,comparisons},null,2));
