import test from 'node:test';
import assert from 'node:assert/strict';
import {summarize} from '../tools/live-columns/samples.mjs';

function fixture(){
  const boundaries=['ready','first','done'].map((key,i)=>({pid:5,name:'prism:'+key,ts:10*(i+1)}));
  const clocks=new Map(boundaries.map(({name},i)=>[name,new Map([[5,i**2]])]));
  const base={pid:5,id:'origin'};
  const nodes=[
    {id:1,callFrame:{codeType:'wasm',functionName:'dot',url:'http://localhost/cpu.wasm'}},
    {id:2,callFrame:{codeType:'wasm',functionName:'anonymous'}},
    {id:3,callFrame:{codeType:'JS',functionName:'private',url:'file:///private'}}
  ];
  const profiles=[
    {...base,name:'Profile',data:{startTime:0}},
    {...base,name:'ProfileChunk',data:{cpuProfile:{nodes,samples:[1,1,1]},timeDeltas:[9,1,10]}},
    {...base,name:'ProfileChunk',data:{cpuProfile:{samples:[2,3,1]},timeDeltas:[-1,2,9]}},
    {...base,name:'ProfileChunk',data:{endTime:30}},
    {...base,pid:6,name:'ProfileChunk',data:{}}
  ];
  return {boundaries,profiles,clocks};
}
test('separate renderer samples from elapsed time and aggregate CPU across stream boundaries',()=>{
  const {boundaries,profiles,clocks}=fixture();
  const [first,rest]=summarize(boundaries.toReversed(),profiles,clocks);
  assert.deepEqual(first.samples,{'module/dot':1,otherWasm:1});
  assert.deepEqual(rest.samples,{'module/dot':1,other:1});
  assert.equal(first.elapsedUs,10);
  assert.equal(first.rendererSeconds,1);
  assert.equal(rest.rendererSeconds,3);
  assert.equal(rest.numericalProfiles,1);
});
test('missing clocks, profile origins and unresolved observations invalidate evidence',()=>{
  const {boundaries,profiles,clocks}=fixture();
  const run=()=>summarize(boundaries,profiles,clocks);
  assert.throws(()=>summarize(boundaries,profiles.slice(1),clocks),/origin/);
  profiles[1].data.cpuProfile.samples[1]=4;
  assert.throws(run,/Unresolved/);
  profiles[1].data.cpuProfile.samples[1]=1;
  clocks.get('prism:first').clear();
  assert.throws(run);
});
test('empty packets are harmless only after the last observed boundary',()=>{
  const {boundaries,profiles,clocks}=fixture();
  const empty={pid:5,id:'origin',name:'ProfileChunk'};
  const expected=summarize(boundaries,profiles,clocks);
  assert.deepEqual(summarize(boundaries,[...profiles,empty],clocks),expected);
  profiles.splice(2,0,empty);
  assert.throws(()=>summarize(boundaries,profiles,clocks),/Incomplete profile/);
});
