// Interpret physical names once. Resolve the full family across shards
// before assigning physical stage ordinals or declaring its coverage.
import {checkpointHeaders} from './checkpoint-headers.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import catalog from '../prism/experts.json' with {type:'json'};
import spec from '../prism/transform.json' with {type:'json'};
import {projectionGroups} from '../src/prism/physical.mjs';
import assert from 'node:assert/strict';

export function importLayout(headers,inventory,profile=graph.facets.desiredState.execution.paging,layouts=spec.layouts){
  const {tensors,projections}=profile;
  const patterns=Object.entries(tensors).map(([kind,source])=>[kind,new RegExp(source)]);
  const weights=new Set(inventory.shards.flatMap(s=>s.entries.map(e=>e.name)));
  const layout=[],families=new Map(),byName=new Map();
  for(const {header} of headers)for(const {name,raw} of header.tensors){
    const matches=patterns.filter(([,p])=>p.test(name));
    if(!matches.length)continue;
    assert.equal(matches.length,1);
    const [[kind,p]]=matches;
    const data=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
    const rank=data.getUint32(BigUint64Array.BYTES_PER_ELEMENT+Number(data.getBigUint64(0,true)),true);
    const entry={name,kind,rank};
    if(kind==='expert'){
      assert.ok(weights.delete(name));
      const match=p.exec(name);
      assert.ok(match.index>0);
      const family=name.slice(0,match.index);
      if(!families.has(family))families.set(family,[]);
      families.get(family).push({name,port:match[1]});
      byName.set(name,entry);
    }
    layout.push(entry);
  }
  for(const [family,group] of families)for(const {name,...projection} of projectionGroups(group,projections,layouts)){
    byName.get(name).projection={family,...projection};
  }
  assert.equal(weights.size,0);
  return {root:inventory.root,layout};
}
if(import.meta.main)console.log(JSON.stringify(importLayout(await checkpointHeaders(process.argv[2]),catalog),null,2));
