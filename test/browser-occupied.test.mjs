import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {occupied} from '../prism/obligations/occupied.mjs';
import {layout,program,lower} from '../tools/occupied/lower.mjs';
import {linked,verify} from '../tools/occupied/verify.mjs';
import {read} from '../tools/incidence/compile.mjs';

test('exact group support survives sign changes, shifted cancellation and live carry',()=>{
  const {ratio,width,word}=layout;
  const {resolve}=occupied(layout);
  const sign=1n<<BigInt(word-1),limb=1n<<BigInt(word);
  for(const value of [-sign,-1n,1n,sign-1n])for(let mask=0;mask<2**ratio;mask++){
    const cells=Array.from({length:ratio},(_,i)=>mask&(1<<i)?value:0n);
    const [active]=resolve(...cells);
    assert.equal(active,mask!==0);
    const increment=cells.reduce((s,w,i)=>s+(w<<BigInt(width*i)),0n);
    for(const prior of [-limb,0n,limb-1n])for(const carry of [-1n,0n,1n]){
      const total=prior+increment+carry;
      const selected=(active?prior+increment:prior)+carry;
      assert.equal(BigInt.asUintN(word,selected),BigInt.asUintN(word,total));
      assert.equal(selected>>BigInt(word),total>>BigInt(word));
    }
  }
  const cancel=Array(ratio).fill(0n);
  cancel[0]=-(1n<<BigInt(width));cancel[1]=1n;
  assert.equal(cancel[0]+(cancel[1]<<BigInt(width)),0n);
  assert.deepEqual(resolve(...cancel),[true]);
  assert.throws(()=>resolve(...cancel.slice(1)),/input count/);
});

test('a different width, group or pair law cannot claim this browser reduction',()=>{
  for(const key of ['ratio','width','word'])
    assert.throws(()=>occupied({...layout,[key]:layout[key]+1}),/SIMD domain/);
  assert.throws(()=>lower('for (ordinal, cell) in group.iter().enumerate() {'),/Unbound/);
  assert.equal(program().proof.key,occupied(layout).key);
});

test('linked support binds browser modules, ABI shapes and execution receipts',async()=>{
  const dir='prism/occupied';
  const record=read(dir,'linked');
  const hash=read(dir,'owner').wasm;
  assert.equal(linked(record).wasm,hash);
  const deployed=read('prism/linear-use','lifecycle').wasmSha256;
  const decision=read(dir,'decision');
  assert.equal(decision.selected,decision.gate.eligible?hash:deployed);
  record.rows.pop();
  assert.throws(()=>linked(record));
  const proof=JSON.parse(readFileSync(join(dir,'equivalence.json')));
  assert.equal(await verify(dir),proof.checkpoint.checkpointKappa);
});
