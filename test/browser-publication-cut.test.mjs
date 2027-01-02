import test from 'node:test';
import assert from 'node:assert/strict';
import {relation,fields,specialize,dispatch} from '../tools/publication-cut/lower.mjs';
import {observe} from '../tools/publication-cut/observe.mjs';
import {publicationCut} from '../prism/obligations/publication-cut.mjs';
import {plan} from '../tools/critical/lower.mjs';
import {laneProgram} from '../tools/settle/lower.mjs';

const {law}=relation;
const names=Object.keys(law.classes);
const classify=Function('issued','witness','peer','computed',law.classify);
const amount=Function('t','stats',law.body);
const empty=()=>Object.fromEntries(Object.values(fields).map(k=>[k,0]));
const initial=()=>Object.fromEntries(names.map(k=>[k,0]));
function measure(items,cut){
  const stats=empty();
  observe(stats,new Map(items.map((item,i)=>[i,item])),cut,1,32,classify,amount,initial());
  return stats;
}

test('The observation cannot grant authority to an unfinished proof',()=>{
  const changed=structuredClone(plan.manifest);
  changed.steps[law.barrier].args=[{step:law.read}];
  assert.throws(()=>publicationCut(changed,x=>x));
  const peer=specialize('lane.mjs',laneProgram('lane.mjs'));
  assert(peer.indexOf('Atomics.add')>peer.indexOf('payloadKappa(bytes)'));
  const team=specialize('lanes.mjs',laneProgram('lanes.mjs'));
  assert(team.indexOf('!equalKappa(data.payload,task.key)')<team.indexOf('ordinal:data.ordinal'));
  assert.match(dispatch(),/if\(result.verified!==key\|\|result.buffer.byteLength!==stride\)/);
  assert.equal(classify(true,true,true,true),undefined);
});

test('Removing a finished proof can expose zero time when another leaf still blocks',()=>{
  const ready={advanced:true,verified:{ordinal:0},accepted:5};
  const late={advanced:true,verified:{ordinal:1},accepted:8};
  const pending={advanced:false,proof:true,accepted:6};
  const joint=measure([late,ready,pending],1);
  assert.deepEqual(joint,measure([pending,ready,late],1));
  assert.equal(joint.cut_span_us,7000);
  assert.equal(joint.cut_computed_us,0);
  assert.equal(joint.cut_peerYes_us,2000);
  assert.equal(joint.cut_witnessYes_us,0);
  const equal=measure([late,{...ready,accepted:8}],1);
  assert.equal(equal.cut_computed_us+equal.cut_pending_us,0);
  assert.equal(equal.cut_peerYes_us,7000);
  assert.throws(()=>measure([ready,ready],1),/ordinal/);
  assert.throws(()=>measure([late],0),/frontier/);
  assert.throws(()=>measure([late,ready],3),/frontier/);
  assert.throws(()=>measure([{...ready,accepted:0}],1),/evidence/);
});

test('Every compiled exposure equals direct omission across absent, tied and ordered classes',()=>{
  function check(t,i){
    if(i<names.length){
      for(const n of [0,1,2])check({...t,[names[i]]:n},i+1);
      return;
    }
    const stats=empty();
    amount(t,stats);
    const last=keys=>Math.max(0,...keys.map(k=>t[k]));
    assert.equal(stats.cut_span_us,last(names));
    for(const [name,affected] of Object.entries(law.effects))
      assert.equal(stats['cut_'+name+'_us'],last(names)-last(names.filter(k=>!affected.includes(k))));
  }
  check({},0);
});
