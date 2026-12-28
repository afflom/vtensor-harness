import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {definitions,indexGrid,location,bindGrid} from '../src/prism/grid-layout.mjs';
import {gridPlan} from '../tools/derive-grid.mjs';
import {dispatch} from '../tools/derive-packing.mjs';
import {museDecoder,qwenRecurrentDecoder} from '../src/prism/decoders.mjs';
import {record} from '../tools/lowering-record.mjs';

const grid=readFileSync('prism/products/grid.bin');
const plan=gridPlan();
test('a different field order preserves the domain but cannot impersonate an admitted wire format',()=>{
  const alternate=structuredClone(definitions);
  alternate.Explicit.records.reverse();
  const changed=indexGrid(alternate.Explicit);
  assert.equal(changed.math,plan.programs.Explicit.math);
  assert.notEqual(changed.layout,plan.programs.Explicit.layout);
  assert.throws(()=>bindGrid(grid,plan.address,alternate),/grid relation/);
  for(const mutate of [
    r=>r.pop(),r=>r.push(r[0]),r=>r[0].span--,
    r=>r[2].fields[0][3]--,r=>r[3].fields[0][1]++
  ]){
    const copy=structuredClone(definitions.Explicit);
    mutate(copy.records);
    assert.throws(()=>indexGrid(copy),/grid relation/);
  }
  for(const i of [0,plan.offset,grid.length-1]){
    const corrupted=Buffer.from(grid);
    corrupted[i]=i?corrupted[i]^1:0;
    assert.throws(()=>bindGrid(corrupted,plan.address),/grid relation/);
    assert.throws(()=>bindGrid(corrupted,kappa(corrupted)),/grid relation/);
  }
});

test('every source bit has exactly one logical field and every lane uses its declared coordinates',()=>{
  const guests=['compiled','oriented','grouped'].map(name=>new WebAssembly.Instance(
    new WebAssembly.Module(readFileSync('dist/'+name+'-graph.wasm'))).exports);
  for(const [kind,tag] of [['Indexed',18],['Explicit',21]]){
    const {fields,domain,base,bytes}=plan.programs[kind];
    const seen=new Set(),n=domain.lanes;
    for(const parts of Object.values(fields))for(const part of parts){
      for(let lane=0;lane<n;lane+=part.period){
        for(let i=0;i<part.bits;i++){
          const bit=location(part,lane)+i;
          assert.ok(bit>=0&&bit<bytes*8&&!seen.has(bit));
          seen.add(bit);
        }
      }
    }
    assert.equal(seen.size,bytes*8);
    // Independent bit interpreter. The first half is an exact unit scale.
    const data=Buffer.from(Array.from({length:bytes},(_,j)=>j*37+19));
    data.writeUInt16LE(0x3c00);
    const field=(name,lane)=>fields[name].reduce((total,part)=>{
      const at=location(part,lane);
      for(let i=0;i<part.bits;i++){
        const bit=at+i;
        total|=((data[bit>>3]>>(bit%8))&1)<<(part.to+i);
      }
      return total;
    },0);
    const expected=Array.from({length:n},(_,i)=>{
      const index=base+field('magnitude',i),selector=field('orientation',i);
      const orientation=domain.parity?grid[plan.offset+selector]:selector;
      const sign=(orientation>>(i%domain.signs))&1?-1:1;
      const mag=grid[index*domain.vector+i%domain.vector];
      return sign*mag*(domain.multiplier.offset+domain.multiplier.step*field('factor',i))/domain.divisor;
    });
    for(const guest of guests){
      const at=guest.__heap_base.value>>>0,x=Math.ceil((at+bytes)/4)*4,y=x+n*4;
      if(y+4>guest.memory.buffer.byteLength)guest.memory.grow(Math.ceil((y+4-guest.memory.buffer.byteLength)/65536));
      const memory=guest.memory.buffer;
      new Uint8Array(memory,at,bytes).set(data);
      const input=new Float32Array(memory,x,n),output=new Float32Array(memory,y,1);
      input.fill(0);
      for(const [i,value] of expected.entries()){
        input[i]=1;
        guest.project_ordered_into(tag,n,at,1,x,y);
        assert.equal(output[0],value,kind+' lane '+i);
        input[i]=0;
      }
    }
  }
});

test('one projection registry resolves both consumers and rejects missing or duplicate wire tags',()=>{
  const template=readFileSync('prism/products/encoded-graph.rs','utf8');
  for(const candidate of [template.replace('const Q8: i32 = 8;',''),
    template.replace('Q8: i32 = 8','Q8: i32 = 0'),template.replace('Q8: i32 = 8','Q8: i32 = 41'),
    template.replace('// @operand-formats','')])assert.throws(()=>dispatch(candidate));
  // Check the independent model interpreter even when a pair of valid
  // tags is transposed. The identity binds encoding as well as width.
  const tags=[...template.matchAll(/^const (\w+): i32 = (\d+);$/gm)];
  for(const definition of [museDecoder,qwenRecurrentDecoder]){
    const {program}=definition();
    const port=program.ports.find(p=>p.axes.length===2);
    for(const [,name,tag] of tags){
      const bound=program.family().bind(port.index,port.axes.map(()=>1),Number(tag));
      assert.equal(bound.encoding,(name==='Q8'?'Q8_0':name)+' little endian');
    }
  }
  const evidence=JSON.parse(readFileSync('prism/lowering.json'));
  assert.deepEqual(record('dist'),evidence);
});
