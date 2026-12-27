// GGUF naming is interpreted once by this model importer. The deployed
// resolver takes the explicit, content-bound layout without pattern matching.
import {checkpointHeaders} from './checkpoint-headers.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import catalog from '../prism/experts.json' with {type:'json'};
import assert from 'node:assert/strict';
const {tensors,projections}=graph.facets.desiredState.execution.paging;
const patterns=Object.entries(tensors).map(([kind,source])=>[kind,new RegExp(source)]);
const weights=new Set(catalog.shards.flatMap(s=>s.entries.map(e=>e.name)));
const layout=[];
for(const {header} of await checkpointHeaders(process.argv[2]))for(const {name,raw} of header.tensors){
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
    const index=projections.indexOf(match[1]);
    assert.ok(index>=0 && match.index>0);
    entry.projection={family:name.slice(0,match.index),index,consumers:projections.length};
  }
  layout.push(entry);
}
assert.equal(weights.size,0);
console.log(JSON.stringify({root:catalog.root,layout},null,2));
