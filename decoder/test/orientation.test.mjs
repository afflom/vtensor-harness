import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {reductionIdentity} from '../src/prism/contractions.mjs';
import {timeline} from '../src/prism/schedule.mjs';
import costs from '../prism/orientation-costs.json' with {type:'json'};
import spec from '../prism/decoder-operands.json' with {type:'json'};
const json=n=>JSON.parse(readFileSync('prism/'+n+'.json'));
const grid=readFileSync('prism/products/grid.bin');
const programs=costs.guests.map(({name,guest,bytes})=>{
  const file=readFileSync('dist/'+name+'-graph.wasm');
  assert.equal(kappa(file),guest);
  assert.equal(file.length,bytes);
  return new WebAssembly.Instance(new WebAssembly.Module(file)).exports;
});

// One IQ3 superblock per row. The first pair of vectors enumerates
// every magnitude and every legal sign selector. Other groups vary
// the ninth bit, factor, selector and position independently.
for(const [tag,entries,selectors,stride] of [[18,256,128,98],[21,512,256,110]]){
  test('IQ3 type '+tag+' realizes every signed coordinate and its ordered and packed views',()=>{
    const explicit=tag===21,rows=entries*selectors,width=256;
    const data=Buffer.alloc(rows*stride);
    for(let r=0;r<rows;r++){
      const pos=r*stride,code=r%entries,sign=Math.floor(r/entries);
      data.writeUInt16LE(0x3c00,pos);
      for(let g=0;g<8;g++){
        const factor=(code+g)&15;
        let masks=0;
        for(let i=0;i<8;i++){
          const c=(code+g+(i<2?0:i))%entries;
          data[pos+2+8*g+i]=c;
          if(explicit)data[pos+66+g]|=(c>>8)<<i;
        }
        for(let j=0;j<4;j++){
          const s=(sign+j+g)%selectors;
          if(explicit)data[pos+74+4*g+j]=s;
          else masks|=s<<(7*j);
        }
        if(explicit)data[pos+106+(g>>1)]|=factor<<((g&1)*4);
        else data.writeUInt32LE((masks|factor<<28)>>>0,pos+66+g*4);
      }
    }
    function bind(api){
      assert.equal(api.row_bytes(tag,width),stride);
      const at=api.__heap_base.value>>>0,x=at+data.length,out=x+width*4;
      const packet=out+rows*4,end=packet+api.input_bytes(tag,width);
      const {memory}=api;
      if(end>memory.buffer.byteLength)memory.grow(Math.ceil((end-memory.buffer.byteLength)/65536));
      new Uint8Array(memory.buffer,at,data.length).set(data);
      const input=new Float32Array(memory.buffer,x,width);
      return (ordered,lane)=>{
        if(lane===undefined)input.set(Float32Array.from(input,(_,i)=>Math.sin(i+1)));
        else{input.fill(0);input[lane]=1;}
        if(ordered)api.project_ordered_into(tag,width,at,rows,x,out);
        else{
          api.encode_into(tag,width,x,packet);
          api.project_into(tag,width,at,rows,packet,out);
        }
        return new Float32Array(memory.buffer,out,rows);
      };
    }
    const [prior,current]=programs.map(bind);
    for(let lane=0;lane<8;lane++){
      const result=current(true,lane);
      for(let r=0;r<rows;r++){
        const code=r%entries,sign=Math.floor(r/entries);
        const mask=explicit?sign:grid[3072+sign];
        const value=grid[(explicit?1024:0)+4*code+lane%4];
        const expected=(mask>>lane&1?-value:value)*(1+2*(code&15))/(explicit?1:4);
        assert.equal(result[r],expected);
      }
    }
    for(const ordered of [true,false]){
      const a=prior(ordered),b=current(ordered);
      assert.ok(Buffer.from(a.buffer,a.byteOffset,a.byteLength).equals(Buffer.from(b.buffer,b.byteOffset,b.byteLength)));
    }
  });
}

test('the new representation changes neither the decoder contract nor the ordered causal trace',()=>{
  const [before,after]=costs.guests;
  assert.notEqual(before.guest,after.guest);
  assert.equal(costs.fixture,identity(json('planes-layers')));
  assert.equal(costs.operands,identity(spec));
  assert.equal(costs.reductionIdentity,reductionIdentity);
  for(const [part,key] of [['layers','guest'],['trunk','wasm']]){
    const control=json('planes-'+part);
    assert.equal(control[key],before.guest);
    assert.deepEqual(json('orientation-'+part),{...control,[key]:after.guest});
  }
  const expected=spec.qwen.weights.filter(w=>w.format===21);
  assert.deepEqual(costs.measurements.map(m=>m.role).sort(),expected.map(w=>w.role).sort());
  for(const m of costs.measurements){
    const w=expected.find(w=>w.role===m.role);
    assert.equal(m.words,m.calls*w.shape[1]);
    assert.equal(m.bytes,m.calls*w.bytes/w.shape[2]);
    assert.deepEqual(m.passes.map(p=>p.name),[before.name,after.name,after.name,before.name]);
    for(const p of m.passes)assert.ok(p.encoded>0&&p.ordered>0);
  }
});

for(const [guest,record,trial] of [
  ['oriented','orientation','prompt'],['grouped','grouped','prompt'],['grouped','grouped','reverse']
]){
test(guest+' '+trial+' costs select a provider and a different guest can resume its causal result',()=>{
  const {prices,selected,resumed,demand,prompt}=json(record+'-'+trial);
  const controls=new Map([['compiled',json('planes-trunk')],[guest,json(record+'-trunk')]]);
  const order=[...controls.keys()];
  if(trial==='reverse'){
    order.reverse();
    const original=json(record+'-prompt');
    assert.equal(original.demand,demand);
    for(const [i,event] of selected.events.entries()){
      for(const k of ['scores','token','successor'])assert.equal(event[k],original.selected.events[i][k]);
    }
  }
  assert.deepEqual(prices.map(p=>p.name),order);
  const candidates=prices.map(p=>{
    assert.equal(p.events[0].kind,'prompt');
    const estimate=timeline({steps:[]},p.schedule);
    assert.equal(estimate.micros,p.admission+p.release+p.events.reduce((n,e)=>n+e.micros,0));
    assert.equal(estimate.transportBytes,p.events.reduce((n,e)=>n+e.transportBytes,0));
    return {p,estimate};
  }).filter(({estimate})=>estimate.peakBytes<=selected.descriptor.capacity);
  const best=candidates.sort((a,b)=>a.estimate.micros-b.estimate.micros||a.estimate.peakBytes-b.estimate.peakBytes)[0];
  assert.deepEqual(selected.estimate,best.estimate);
  assert.equal(selected.descriptor.provider,best.p.descriptor.provider);
  assert.notEqual(selected.descriptor.provider,resumed.descriptor.provider);
  assert.notEqual(selected.name,resumed.name);
  for(const p of [...prices,selected,resumed]){
    assert.equal(p.demand,demand);
    assert.equal(p.receipt,identity(controls.get(p.name)));
    assert.equal(p.descriptor.scope,'comparison');
    assert.equal(p.events.length,2);
    assert.equal(p.attributes.length,p.events.length);
    for(const [i,e] of p.events.entries()){
      assert.equal(e.hits,0);
      assert.equal(e.position,prompt.length+i-1);
      for(const k of ['position','successor','token'])assert.equal(e[k],selected.events[i][k]);
      if(e.kind!=='restore'){
        for(const k of ['scores','words','products'])assert.equal(e[k],selected.events[i][k]);
      }
      assert.equal(p.attributes[i]['prism.provider'],p.descriptor.provider);
      for(const [key,value] of Object.entries(e))assert.equal(p.attributes[i]['prism.'+record+'.'+key],value);
    }
  }
  const [restore,next]=resumed.events;
  assert.equal(restore.kind,'restore');
  assert.equal(restore.successor,selected.retained.successor);
  assert.equal(restore.products+restore.reads+restore.bytes+restore.transportBytes,0);
  assert.equal(restore.stateBytes,selected.retained.costs.writtenBytes);
  assert.ok(restore.stateBytes>0&&next.products>0);
  assert.equal(next.kind,'continuation');
});
}
