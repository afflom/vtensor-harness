// Header-only preflight. Actual payload authentication remains the
// responsibility of verifiedSnapshot in the full browser comparison.
import {planPages} from '../src/prism/paging.mjs';
import {product} from '../src/prism/qwen.mjs';
import catalog from '../prism/experts.json' with {type:'json'};
import manifest from '../prism/qwen.json' with {type:'json'};
import {checkpointHeaders} from './checkpoint-headers.mjs';
import {importLayout} from './import-layout.mjs';
import expected from '../prism/tensor-layout.json' with {type:'json'};
import assert from 'node:assert/strict';

const headers=await checkpointHeaders(process.argv[2]);
assert.deepEqual(importLayout(headers,catalog),expected);
const experts=new Map();
for(const [shard,file] of catalog.shards.entries())for(const entry of file.entries){
  experts.set(entry.name,{...entry,shard,units:manifest.geometry.expert_count});
}
const plan=await planPages({
  experts,root:product.root,size:product.size,catalog:product.catalog,
  files:product.shards.map(s=>({metadata:{originalURL:s.url}})),open:async()=>headers
},{readHeader:async blob=>blob.header});
assert.equal(plan.context,product.context);
console.log(JSON.stringify({root:plan.root,indexedBytes:plan.indexedBytes,tensors:plan.tensors,roles:plan.roles}));
