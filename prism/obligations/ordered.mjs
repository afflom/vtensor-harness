// An ordered placement is admissible when every logical source is already
// the complete byte domain of one file. Prove that property over the same
// coverage relation used to reconstruct the shared volume.
import {link} from './volume.mjs';
import {identity} from '../../src/prism/intent.mjs';
export function ordered(model){
  let total=0;
  const regions=model.shards.map(({bytes},index)=>{
    const start=total;
    total+=bytes;
    if(!Number.isSafeInteger(total))throw Error('Invalid ordered extent');
    return [start,index,0,bytes];
  });
  const graph={sources:model.shards.map(s=>s.sha256),regions};
  const volume={root:model.root,start:0,size:total,bytes:total,layout:identity(graph)};
  const plan=link(model,volume,graph);
  const names=new Set();
  const files=plan.shards.map(({header,runs},i)=>{
    const shard=model.shards[i],name=new URL(shard.url).pathname.split('/').at(-1);
    if(!name||names.has(name)||name==='prism.img'||header||runs.length!==1||
      runs[0][0]!==regions[i][0]||runs[0][1]-runs[0][0]!==shard.bytes)
      throw Error('Ambiguous ordered placement');
    names.add(name);
    return {name,size:shard.bytes,url:shard.url};
  });
  return {files,root:model.root,size:total,key:identity(plan),relation:plan.relation};
}
