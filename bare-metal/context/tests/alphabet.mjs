// A finite inverse independent of the word emitter. Reject a changed
// address function even if the extents and values are otherwise intact.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

export function verifyWords({integer,packet,words},witness,kappa,harness){
  const grid=readFileSync(resolve(harness,'prism/products/grid.bin'));
  const digest=text=>kappa(Buffer.from(text));
  const symbols=new Set(['MAGNITUDES','NEGATE','PARITY']);
  assert.deepEqual(words.plans,witness.entries);
  assert.equal(digest(integer.source),witness.members[0].dictionary);
  for(const prior of witness.members.filter(m=>m.dictionary!==witness.members[0].dictionary))
    assert.equal(digest(packet.source),prior.dictionary,'incorrect byte projection');
  function invert(text){
    const rows=text.split('\n');
    const pending=new Set(symbols);
    for(const {name,bytes,count,alignment} of witness.entries){
      assert.ok(pending.delete(name));
      const type='Aligned'+name;
      assert.equal(bytes,alignment);
      const plain='[u8;'+bytes+']';
      const [_,a,t,n,c]=rows.shift().match(/^#\[repr\(C,align\((\d+)\)\)\] struct (\w+)\(\[\[u8;(\d+)\];(\d+)\]\);$/);
      assert.deepEqual([+a,t,+n,+c],[alignment,type,bytes,count]);
      const [,key,record,value]=rows.shift().match(/^static (\w+):(\w+)=\2\((.*)\);$/);
      assert.deepEqual([key,record],[name,type]);
      assert.equal(rows.shift(),'const _:()=assert!(size_of::<'+type+'>()=='+bytes*count+');');
      if(name==='MAGNITUDES'){
        const cells=JSON.parse(value);
        assert.equal(cells.length,count);
        assert.equal(JSON.stringify(cells),value);
        for(const [i,row] of cells.entries()){
          assert.deepEqual(row,[...grid.subarray(i*bytes,(i+1)*bytes)]);
          assert.ok(row.length===bytes&&row.every(x=>x>=0&&x<128));
        }
        assert.equal(rows.shift(),'const _:()=assert!(GRID_BYTES=='+bytes*count+'&&VECTOR=='+bytes+');');
        assert.equal(rows.shift(),'#[inline(always)] fn magnitude(i:usize)->'+plain+'{MAGNITUDES.0[i]}');
      }else{
        assert.equal(value,'instruction::'+name);
        assert.equal(rows.shift(),'impl core::ops::Index<usize> for '+type+'{type Output='+plain+';');
        assert.equal(rows.shift(),'#[inline(always)] fn index(&self,i:usize)->&Self::Output{&self.0[i]}}');
      }
    }
    assert.equal(pending.size,0);
    assert.equal(rows.join('\n'),packet.source,'changed packet arithmetic');
  }
  invert(integer.source);
  const mutations=[
    [/align\(\d+\)/,'align(1)'],[/MAGNITUDES\.0\[i\]/,'MAGNITUDES.0[0]'],
    [/self\.0\[i\]/,'self.0[i+1]'],[/instruction::NEGATE/,'instruction::PARITY'],
    [/instruction::PARITY/,'instruction::NEGATE'],[/\(\[\[\d+,/,'([[255,'],
    [/partial_scale\(sum,m\)/,'partial_scale(sum,1)']
  ];
  for(const [before,after] of mutations){
    const bad=integer.source.replace(before,after);
    assert.notEqual(bad,integer.source);
    assert.throws(()=>invert(bad));
  }
  console.log('Verified dictionary inversion and refused',mutations.length,'storage and read substitutions');
}
