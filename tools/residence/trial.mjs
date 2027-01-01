import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {filenames} from '../probe-browser.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {capacity} from '../../src/host/capacity.mjs';
import {resolveExtents} from '../../native/activation/domain.mjs';
import {product} from '../../src/prism/qwen.mjs';
import plan from '../../prism/residence/demand.json' with {type:'json'};
const root=resolve(process.argv[2]);
const observe=()=>JSON.parse(execFileSync('python3',['-IB','tools/residence/present.py',...filenames],
  {input:JSON.stringify(plan.parts)}));
const io=()=>Object.fromEntries(readFileSync('/proc/self/io','utf8').trim().split('\n').map(s=>{
  const [k,v]=s.split(': ');return [k,Number(v)];
}));
for(const [target,src] of [['control','app'],['alias','variant'],['alias','variant'],['control','app']]){
  const runtime=join(root,target);
  const {inspect}=await import(join(root,src,'native/activation/receipt.mjs'));
  const image=createHash('sha256').update(readFileSync(join(runtime,'bin/verify-stream'))).digest('hex');
  const initial=observe(),host=capacity(),before=io(),start=performance.now();
  const results=await resolveExtents(product.shards,host.threads,undefined,
    (shard,i,signal)=>inspect(filenames[i],shard,signal,runtime));
  const elapsedMs=performance.now()-start,after=io(),final=observe();
  assert.equal(identity(results),product.root);
  console.log(JSON.stringify({target,image,initial,host,elapsedMs,final,root:product.root,
    verified:product.size,rchar:after.rchar-before.rchar,storage:after.read_bytes-before.read_bytes}));
}
