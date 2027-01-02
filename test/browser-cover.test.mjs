import test from 'node:test';
import assert from 'node:assert/strict';
import {difference,cover} from '../prism/obligations/cover.mjs';
import {barrier} from '../tools/cover/barrier.mjs';
import {identity} from '../src/prism/intent.mjs';
import {verifyCover} from '../tools/cover/compile.mjs';
import {read} from '../tools/cover/decision.mjs';

test('interval projection agrees with byte sets for every pair of small ordered, overlapping and repeated frames',()=>{
  const all=Array.from({length:9},(_,i)=>i);
  const intervals=all.flatMap(a=>all.slice(a+1).map(b=>[a,b]));
  for(const x of intervals)for(const y of intervals){
    const result=difference([[0,8]],[x,y,x]);
    const materialize=([a,b])=>all.slice(a,b);
    const removed=new Set([x,y].flatMap(materialize));
    assert.deepEqual(result.flatMap(materialize),all.slice(0,-1).filter(i=>!removed.has(i)));
  }
  assert.throws(()=>difference([[0,2],[3,5]],[[1,4]]));
  assert.throws(()=>difference([[0,2],[1,3]],[]));
  assert.throws(()=>difference([[0,2]],[[2,3]]));
  assert.throws(()=>difference([[0,2]],[[-1,1]]));
});

test('only source bytes with an exact transport witness move behind the receive barrier',()=>{
  const part=(size,header)=>({size,header,alignment:2});
  const encoding={original:[part(7,2),part(8,2)],output:[part(8,4),part(10,2)]};
  const fixed=[[[0,7]],[[0,4],[6,8]]];
  const run=frames=>cover(encoding,fixed,frames,3);
  const frames=[[0,0,4,4],[0,4,3,3],[0,5,3,3],[1,2,1,1],[1,4,2,2],[1,4,2,2]];
  const result=run(frames);
  assert.equal(result.joint,7);
  assert.equal(result.source,13);
  assert.equal(result.preflight,6);
  assert.equal(result.overlap,2);
  assert.equal(result.frames.length,4);
  assert.deepEqual(result.jobs,[
    {shard:0,start:0,bytes:2},{shard:1,start:0,bytes:2},{shard:1,start:6,bytes:2}
  ]);
  for(const invalid of [[0,3,4,4],[1,2,3,3],[1,3,1,1],[1,6,1,1],[1,9,1,2],[2,0,1,1],[0,4,0,0]])
    assert.throws(()=>run([invalid]));
});

test('the reader requires every independent issue and a successful receiver join',()=>{
  const a=barrier(10,8),b=barrier(10,8);
  for(const i of [9,1,4,2,1,0,9,5,7,3,6])a.issued(i);
  assert.throws(()=>a.received(false),/Incomplete/);
  for(const invalid of [10,-1,NaN,0.5])assert.throws(()=>a.issued(invalid));
  a.issued(8);
  assert.throws(()=>a.require());
  assert.throws(()=>a.received(true));
  assert.throws(()=>a.require());
  assert.throws(()=>b.received(false));
  const clean=barrier(10,8);
  for(let i=0;i<10;i++)clean.issued(i);
  clean.received(false);
  clean.require();
  assert.throws(()=>clean.received(false));
  assert.throws(()=>b.require());
});

test('moving a gap, changing an alignment or substituting a split invalidates the fixed cover',()=>{
  const dir='prism/cover',layout=read(dir,'layout'),record=read(dir,'cover');
  assert.equal(verifyCover(layout,record),record.key);
  for(const mutate of [v=>v.output.reverse(),v=>v.original[0].header++,v=>v.output[0].name+='!',v=>v.original[0].alignment=0]){
    const copy=structuredClone(layout);
    mutate(copy);
    assert.throws(()=>verifyCover(copy,record));
  }
  const {key,...body}=structuredClone(record);
  body.jobs[0].start++;
  assert.throws(()=>verifyCover(layout,{key:identity(body),...body}));
});
