// This is a checkpoint fixture, not a dispatch table. Resolve observation
// sites by their operation and operand edges, never by the row number.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import profile from '../prism/trunk.json' with {type:'json'};
import native from '../prism/trunk-native.json' with {type:'json'};
const [dir]=process.argv.slice(2);
const read=(...parts)=>readFileSync(join(dir,...parts));
const input=native.rows[0].input;
const layer=profile.layout[1].prefix;
const records=read('trace','operations.txt').toString().trim().split('\n').map(line=>{
  const [index,op,quoted,n,...args]=line.match(/"(?:[^"\\]|\\.)*"|\S+/g);
  assert.ok(/^\d+$/.test(index));
  return {index,op,name:JSON.parse(quoted),words:Number(n),args:args.map(x=>JSON.parse(x))};
});
function match(predicate){
  const nodes=records.filter(predicate);
  assert.equal(nodes.length,1);
  return nodes[0];
}
const weight=(op,port)=>match(x=>x.op===op&&x.args.includes(layer+port+'.weight'));
const parent=(node,i)=>match(x=>x.name===node.args[i]);
const scaled=weight('MUL','hc_attn_norm');
const up=weight('MUL_MAT','hc_attn_up');
const conv=weight('SSM_CONV','ssm_conv1d');
const state=match(x=>x.op==='VIEW'&&x.name.startsWith('new_state-'));
const sites={
  'hc_attn.normalized':parent(scaled,0),'hc_attn.scaled':scaled,
  hc_attn_down_inject:weight('MUL_MAT','hc_attn_down_inject'),
  'hc_attn.silu':parent(up,1),hc_attn_up:up,
  attn_qkv_gate:weight('MUL_MAT','attn_qkv_gate'),conv,
  'conv.silu':match(x=>x.op==='SILU'&&x.args.includes(conv.name)),
  dt:match(x=>x.op==='SOFTPLUS'),memory:state
};
const observations={};
for(const [key,site] of Object.entries(sites)){
  const reference=read('trace','row.'+site.index);
  assert.equal(reference.length,site.words*Float32Array.BYTES_PER_ELEMENT);
  const compare=folder=>{
    const result=read(folder,'first',key);
    assert.equal(result.length,reference.length);
    let different=0,maxError=0;
    for(let i=0;i<result.length;i+=Float32Array.BYTES_PER_ELEMENT){
      if(result.readUInt32LE(i)!==reference.readUInt32LE(i))different++;
      const delta=Math.abs(result.readFloatLE(i)-reference.readFloatLE(i));
      assert.ok(Number.isFinite(delta));
      maxError=Math.max(delta,maxError);
    }
    return {different,maxError,result:kappa(result)};
  };
  observations[key]={words:site.words,reference:kappa(reference),cpu:compare('encoded'),portable:compare('matched')};
}
const scores=read('trace','scores.log').toString().trim().split('\n').map(line=>line.split(' ').slice(1).map(Number));
assert.equal(scores.length,2);
assert.deepEqual(scores[0],scores[1]);
assert.equal(scores[0][0],native.rows[0].native);
console.log(JSON.stringify({control:identity(native),observer:kappa(readFileSync('tools/provider-observe.cpp')),
  input,token:scores[0][0],logprob:scores[0][1],observations},null,2));
