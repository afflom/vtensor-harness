import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspect,verify} from '../tools/grid-translation/verify.mjs';
import {consumer} from '../tools/grid-translation/linked.mjs';

const dir='prism/grid-translation';
const read=k=>JSON.parse(readFileSync(dir+'/'+k+'.json'));
test('offline address, lane and linked row evidence agrees with the Console decision',async()=>{
  assert.deepEqual(await inspect(dir),read('numerical'));
  assert.equal(await verify(dir),read('equivalence').checkpoint.checkpointKappa);
});

test('producer instructions cannot consume activation reductions or cross the publication point',()=>{
  const code=readFileSync(dir+'/compact.wat','utf8');
  for(const fn of code.trimEnd().split(/(?=^  \(func )/m)){
    const [head,...ops]=fn.split('\n').map(s=>s.trim().split(/\s+/));
    const symbol=head[1].slice(1);
    const start=ops.findIndex(([op])=>op==='v128.load8x8_u');
    const body=ops.slice(ops.slice(0,start).findLastIndex(([op])=>op==='i16x8.splat'));
    const first=body.findIndex(([op])=>op==='i16x8.extract_lane_u');
    const shifted=body.findIndex(([op])=>op==='i16x8.shl');
    const test=xs=>consumer(xs,symbol);
    assert(test(body).some(([op])=>op==='i32x4.dot_i16x8_s'));
    assert.throws(()=>test(body.with(first,body[first].slice(0,1).concat('0'))));
    assert.throws(()=>test(body.with(shifted-1,['i32.const','0'])));
    assert.throws(()=>test(body.filter(([op])=>op!=='memory.copy')));
    assert.throws(()=>test([['i16x8.relaxed_dot_i8x16_i7x16_s'],...body]));
  }
});
