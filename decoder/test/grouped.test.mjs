import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {layouts,resolveLayout} from '../src/prism/grouped-layout.mjs';
import {derive} from '../tools/derive-grouped.mjs';
import {reductionIdentity} from '../src/prism/contractions.mjs';
const json=name=>JSON.parse(readFileSync('prism/'+name+'.json'));
const moduleBytes=name=>readFileSync('dist/'+name+'.wasm');
const instantiate=name=>new WebAssembly.Instance(new WebAssembly.Module(moduleBytes(name))).exports;

test('layout admission requires the complete declared bit relation',()=>{
  for(const edit of [
    s=>s.fields.pop(),s=>s.fields.push(s.fields[0]),
    s=>s.fields[3][6]--,s=>s.fields[2][3]++,s=>s.fields[0][2]=0,
    s=>s.segments.at(-1)[2][1]='c',s=>s.segments.at(-1)[2]=['a','lane','c','b'],
    s=>s.segments[0][1]++,s=>s.bias++,s=>s.axes.c++
  ]){
    const candidate=structuredClone(layouts.AffineFive);
    edit(candidate);
    assert.throws(()=>resolveLayout('AffineFive',candidate),/bit relation/);
  }
  const source=readFileSync('prism/products/direct.rs','utf8');
  const generated=derive(source);
  for(const [name,spec] of Object.entries(layouts)){
    const plan=resolveLayout(name);
    assert.equal(resolveLayout(name,{...spec,fields:spec.fields.toReversed()}).address,plan.address);
    assert.ok(generated.includes(plan.address));
  }
  assert.throws(()=>derive(''),/adapter/);
});

// Toggle each code or factor bit in its own row. Keep the two binary16
// scales finite. Probe each logical coordinate and then their composition.
for(const [tag,kind] of [[12,'AffineFour'],[13,'AffineFive'],[14,'SignedSix']]){
  test(kind+' independently addressed coefficient and packet projections',()=>{
    const {width,stripes,bytes,halves}=resolveLayout(kind);
    const n=width*stripes.length,scalar=instantiate('decoder');
    const old=instantiate('compiled-graph'),current=instantiate('grouped-graph');
    const row=Buffer.from(Array.from({length:bytes},(_,i)=>i*73+11));
    row.writeUInt16LE(0x3c00,halves.d);
    if(halves.m!==undefined)row.writeUInt16LE(0xb800,halves.m);
    const rows=[row];
    for(let b=0;b<bytes;b++){
      if(Object.values(halves).some(at=>at===b||at+1===b))continue;
      for(let bit=0;bit<8;bit++){
        const changed=Buffer.from(row);
        changed[b]^=1<<bit;
        rows.push(changed);
      }
    }
    const weights=Buffer.concat(rows);
    const readers=[scalar,old,current].map(api=>{
      const base=api.__heap_base.value>>>0;
      const input=Math.ceil((base+weights.length)/4)*4,packet=input+n*4;
      const out=packet+(api===scalar?0:api.input_bytes(tag,n));
      const end=out+rows.length*4;
      if(end>api.memory.buffer.byteLength)api.memory.grow(Math.ceil((end-api.memory.buffer.byteLength)/65536));
      const data=new Uint8Array(api.memory.buffer);
      data.set(weights,base);
      return (x,packed)=>{
        data.set(new Uint8Array(x.buffer),input);
        if(api===scalar)return data.slice(api.project(base,tag,n,rows.length,input),end);
        if(packed){
          api.encode_into(tag,n,input,packet);
          api.project_into(tag,n,base,rows.length,packet,out);
        }else api.project_ordered_into(tag,n,base,rows.length,input,out);
        return data.slice(out,end);
      };
    });
    const [reference,control,lowered]=readers;
    const x=new Float32Array(n);
    for(let i=0;i<n;i++){
      x[i]=i%2?-1:1;
      assert.deepEqual(lowered(x,false),reference(x,false));
      assert.deepEqual(lowered(x,true),control(x,true));
      x[i]=0;
    }
    for(let i=0;i<n;i++)x[i]=Math.sin(i);
    assert.deepEqual(lowered(x,false),reference(x,false));
    assert.deepEqual(lowered(x,true),control(x,true));
  });
}

test('the same guest binds both projection orders, the two layers and the Qwen continuation',()=>{
  const costs=json('grouped-costs');
  assert.equal(costs.equations,reductionIdentity);
  assert.equal(costs.operands,identity(json('decoder-operands')));
  assert.equal(costs.workload,identity(json('nonlinear-layers')));
  assert.deepEqual(costs.counts,json('contraction-costs').counts);
  assert.notEqual(costs.guests.compiled,costs.guests.grouped);
  for(const [name,digest] of Object.entries(costs.guests))
    assert.equal(kappa(moduleBytes(name+'-graph')),digest);
  for(const [part,key] of [['layers','guest'],['trunk','wasm']]){
    const baseline=json('planes-'+part);
    assert.equal(baseline[key],costs.guests.compiled);
    assert.deepEqual(json('grouped-'+part),{...baseline,[key]:costs.guests.grouped});
  }
  for(const table of [costs.costs,costs.ordered])for(const profiles of Object.values(table)){
    assert.ok(profiles.grouped.projectMs>0);
    for(const k of ['rows','weightBytes'])assert.equal(profiles.grouped[k],profiles.compiled[k]);
  }
});
