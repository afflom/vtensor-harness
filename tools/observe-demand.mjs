// Scores are evaluated on the next disclosed position. The aggregate prompt
// cannot identify a predecessor for the first decode selection.
import {demandHistory} from '../src/prism/demand.mjs';
import trace from '../prism/route-sample.json' with {type:'json'};
import release from '../prism/browser-fold.json' with {type:'json'};
import catalog from '../prism/experts.json' with {type:'json'};
import layout from '../prism/tensor-layout.json' with {type:'json'};
import assert from 'node:assert/strict';

export function observation() {
  assert.equal(trace.weights,catalog.root);
  assert.equal(layout.root,catalog.root);
  const projections=new Map(layout.layout.map(e=>[e.name,e.projection]));
  const registry=new Map();
  const bytes=Buffer.from(catalog.root.split(':')[1],'hex').length;
  for(const shard of catalog.shards)for(const {leaves,name} of shard.entries){
    const data=Buffer.from(leaves,'base64');
    for(let i=0;i<data.length;i+=bytes){
      const digest=data.toString('hex',i,i+bytes);
      if(!registry.has(digest))registry.set(digest,{...projections.get(name),key:i/bytes});
    }
  }
  const records=Array.from(registry.values());
  const steps=release.trials[0].metrics.outputTokens-1;
  const {tensors,width}=release.routed;
  const decode=trace.groups.slice(-steps*tensors);
  const history=demandHistory();
  const channels=new Map();
  const totals={};
  const byUses={};
  function record(detail,consecutive,hit){
    const row=detail[consecutive?'continued':'entered']??={hits:0,observations:0};
    ++row.observations;
    if(hit)++row.hits;
  }
  for(let start=0;start<decode.length;start+=tensors){
    const selections=new Map();
    for(const ids of decode.slice(start,start+tensors)){
      assert.equal(ids.length,width);
      const group=ids.map(i=>records[i]);
      const {family,index,consumers}=group[0];
      assert.ok(group.every(v=>v.family===family&&v.index===index));
      const keys=group.map(v=>v.key);
      if(!selections.has(family))selections.set(family,{keys,indices:new Set(),consumers});
      const s=selections.get(family);
      assert.deepEqual(keys,s.keys);
      assert.ok(!s.indices.has(index));
      s.indices.add(index);
    }
    for(const [family,{indices,keys,consumers}] of selections){
      assert.equal(indices.size,consumers);
      const stream=channels.get(family)??{uses:new Map()};
      if(stream.before)for(const k of stream.prev){
        const used=stream.uses.get(k);
        record(totals,stream.before.includes(k),keys.includes(k));
        record(byUses[used]??={},stream.before.includes(k),keys.includes(k));
      }
      history.advance(family,keys);
      for(const k of keys)stream.uses.set(k,(stream.uses.get(k)??0)+1);
      stream.before=stream.prev;stream.prev=keys;
      channels.set(family,stream);
    }
  }
  return {steps,families:channels.size,width,totals,byUses,predictions:history.stats()};
}
if(import.meta.main)console.log(JSON.stringify(observation(),null,2));
