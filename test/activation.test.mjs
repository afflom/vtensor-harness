import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {resolveExtents} from '../native/activation/domain.mjs';
import {evidencePool} from '../tools/activation/snapshots.mjs';

const demand=source=>({source,coordinate:0,kappa:'proof',bytes:source.size});
const extents=Array.from('abc',(kappa,bytes)=>({bytes,kappa}));
test('checkpoint join is bounded by physical lanes and independent of completion order',async()=>{
  const release=Promise.withResolvers();
  const order=[];
  const result=resolveExtents(extents,2,undefined,async (request,i)=>{
    order.push(i);
    if(i===0)await release.promise;
    if(i===2)release.resolve();
    return request;
  });
  assert.deepEqual(order,[0,1]);
  assert.deepEqual(await result,extents);
  await assert.rejects(resolveExtents(extents,0,undefined,()=>{}),/capacity|admissible/);
});
test('bad receipt cancels siblings and waits for termination before rejecting',async()=>{
  let drained=false;
  await assert.rejects(resolveExtents(extents,2,undefined,async (value,i,signal)=>{
    assert(i<2);
    if(i===1)return extents[0];
    await once(signal,'abort');
    drained=true;
    signal.throwIfAborted();
  }),/Unbound/);
  assert(drained);
});
test('only the identical immutable object and coordinate can carry a proof',async()=>{
  let calls=0;
  const verify=evidencePool(1,async req=>{calls++;return req;});
  const a=demand(new Blob(['x']));
  const first=await verify(a);
  assert(Object.isFrozen(first));
  assert.equal(first,await verify({...a}));
  assert.throws(()=>verify({...a,kappa:'changed'}),/Incompatible/);
  await verify({...a,coordinate:1});
  await verify(demand(new Blob(['x'])));
  const f=demand(new File(['x'],'test'));
  await Promise.all([verify(f),verify(f)]);
  await verify(f);
  assert.equal(calls,5);
});
test('one cancellation retains a shared read and last cancellation releases its lane',async()=>{
  const jobs=[];
  const verify=evidencePool(1,async (req,signal)=>{
    const ready=Promise.withResolvers();
    jobs.push({ready,signal});
    await Promise.race([ready.promise,once(signal,'abort')]);
    return req;
  });
  const a=demand(new Blob(['a'])),b=demand(new Blob(['b']));
  const x=new AbortController(),y=new AbortController();
  const first=verify(a,x.signal),second=verify(a,y.signal),third=verify(b);
  x.abort();
  await assert.rejects(first,{name:'AbortError'});
  assert.equal(jobs.length,1);
  assert(!jobs[0].signal.aborted);
  y.abort();
  await assert.rejects(second,{name:'AbortError'});
  assert(jobs[0].signal.aborted);
  jobs[1].ready.resolve();
  assert.equal((await third).kappa,b.kappa);
});
test('failure never publishes a reusable result',async()=>{
  const a=demand(new Blob(['a']));
  let attempts=0;
  const resolve=evidencePool(1,async req=>++attempts===1?{...req,bytes:0}:req);
  await assert.rejects(resolve(a),/mismatch/);
  assert.equal((await resolve(a)).bytes,1);
  assert.equal(attempts,2);
});

import {inspect} from '../native/activation/receipt.mjs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
test('native receipt requires a successful helper, exact framing and an unchanged backing',async t=>{
  const root=await mkdtemp(join(tmpdir(),'prism-binding-'));
  t.after(()=>rm(root,{recursive:true}));
  const file=join(root,'weights');
  const helper=join(root,'bin/verify-stream');
  await mkdir(join(root,'bin'));
  const bytes=Buffer.from('data');
  const expected={bytes:bytes.length,kappa:kappa(bytes)};
  const line=expected.bytes+' '+expected.kappa.split(':')[1];
  const check=()=>inspect(file,expected,undefined,root);
  const program=body=>writeFile(helper,'#!/bin/sh\n'+body+'\n',{mode:0o700});
  await writeFile(file,bytes);
  await assert.rejects(check(),{code:'ENOENT'});
  await program('exit 0');
  await assert.rejects(check(),/Missing/);
  await program('echo '+line+'; exit 1');
  await assert.rejects(check(),/Missing/);
  await program('echo '+line+'; echo '+line);
  await assert.rejects(check(),/Excess/);
  await program('echo '+line);
  assert.deepEqual(await check(),expected);
  await program('mv "$(dirname "$0")/../weights" "$(dirname "$0")/../old"\n'+
    'printf data > "$(dirname "$0")/../weights"\necho '+line);
  await assert.rejects(check(),/changed/);
});

test('production verification closes both provider paths and matches the published timings',async()=>{
  const {table}=await import('../tools/activation/report.mjs');
  const {readFileSync}=await import('node:fs');
  const report=await table('prism/activation');
  assert(readFileSync('prism/activation/README.md','utf8').includes(report));
});

test('peer review separates readiness from delivery and excludes request data',async()=>{
  const {activation}=await import('../.agents/skills/prism-host-performance/scripts/comparison.mjs');
  const {readFileSync}=await import('node:fs');
  const load=key=>JSON.parse(readFileSync('prism/activation/'+key+'.json'));
  const rows=activation(load);
  for(const row of [...rows.linux,...rows.chromium]){
    assert(Object.values(row).every(n=>Number.isFinite(n)||typeof n==='boolean'));
  }
  const data=load('scans');
  data.pairs.reverse();
  data.pairs[0].runs[0].work.prefill++;
  assert.throws(()=>activation(key=>key==='scans'?data:load(key)));
});
