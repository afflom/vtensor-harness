import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkpointHeaders} from './checkpoint-headers.mjs';
import {interpret} from '../src/prism/gguf-model.mjs';
export {interpret};
import {identity} from '../src/prism/intent.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {product} from '../src/prism/qwen.mjs';
import catalog from '../prism/experts.json' with {type:'json'};
import profile from '../prism/trunk.json' with {type:'json'};
import {openAddressedOperands} from './trunk-reader.mjs';
import {filenames} from './probe-browser.mjs';
import manifest from '../prism/qwen.json' with {type:'json'};

export async function importTrunk(build,lease){
  const headers=await checkpointHeaders(build,lease);
  const spec=interpret(headers);
  const graph=bindQwenText(spec,()=>assert.fail('Unexpected payload read'));
  const {logits,greedy,layout,deferred}=graph;
  return {spec,report:{root:manifest.root,parameters:spec.parameters,operands:identity(spec.operands),
    count:spec.operands.length,layout,deferred,logits:logits.binding,greedy:greedy.binding,
    requirements:identity(greedy.requirements)}};
}
export function openOperands(capacity,signal){
  const readIndex=name=>readFileSync(new URL('../prism/'+name,import.meta.url));
  const {fixed}=JSON.parse(readIndex('fixed-root.json'));
  const evidence={record:JSON.parse(readIndex('fixed.json')),load:()=>readIndex('fixed.bin')};
  return openAddressedOperands(product.shards,filenames,catalog,
    {root:product.root,catalog:product.catalog,count:manifest.geometry.expert_count,fixed},capacity,signal,evidence);
}

export async function openTrunk(build,capacity,signal){
  const lease=await openOperands(capacity,signal);
  try{
    const {spec,report}=await importTrunk(build,lease);
    assert.deepEqual(report,profile);
    const read=lease.bind(spec.operands);
    return Object.freeze({spec,report,read,check:lease.check,stats:lease.stats,close:lease.close,signal:lease.signal});
  }catch(e){lease.close();throw e;}
}
if(import.meta.main){
  const {report}=await importTrunk(process.argv[2]);
  console.log(JSON.stringify(report,null,2));
}
