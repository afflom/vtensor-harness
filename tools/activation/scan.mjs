import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {filenames} from '../probe-browser.mjs';
import {inspect} from '../../native/activation/receipt.mjs';
import {resolveExtents} from '../../native/activation/domain.mjs';
import {product} from '../../src/prism/qwen.mjs';
import {acquire} from '../../src/native/cache.mjs';
import {capacity} from '../../src/host/capacity.mjs';
import {identity} from '../../src/prism/intent.mjs';
const io=()=>Object.fromEntries(readFileSync('/proc/self/io','utf8').trim().split('\n').map(line=>{
  const [key,value]=line.split(': ');
  return [key,Number(value)];
}));
const [runtime,baseline]=process.argv.slice(2);
const lanes=capacity().threads;
const scan=async (run,width)=>{
  const jobs=product.shards;
  const before=io();
  const start=performance.now();
  const observed=await resolveExtents(jobs,width,undefined,(job,i,signal)=>run(filenames[i],job,signal));
  const elapsedMs=performance.now()-start;
  const after=io();
  assert.equal(identity(observed),product.root);
  console.log(JSON.stringify({provider:run.name,workers:Math.min(width,jobs.length),elapsedMs,bytes:product.size,
    logical:after.rchar-before.rchar,readBytes:after.read_bytes-before.read_bytes,root:product.root}));
};
const native=(file,shard,signal)=>inspect(file,shard,signal,runtime);
const original=(file,shard,signal)=>acquire(file,shard,{runtime:baseline,signal});
const plans=[[original,1],[native,1],[native,lanes]];
for(const args of [...plans,...plans.toReversed()])await scan(...args);
