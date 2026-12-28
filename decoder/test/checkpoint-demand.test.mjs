import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {openCheckpoint} from '../src/prism/checkpoint.mjs';
import {openAddressedOperands} from '../tools/trunk-reader.mjs';
import artifact from '../prism/verifier.json' with {type:'json'};

const capacity=artifact.bytes+artifact.width;
const stride=artifact.width+7,offset=11,count=3;
function fixture(){
  const data=Buffer.from(Array.from({length:offset+stride*count+5},(_,i)=>i%251));
  const source=createHash('sha256').update(data).digest('hex');
  const shards=[{bytes:data.length,kappa:kappa(data),sha256:source}];
  const root=identity(shards.map(({bytes,kappa})=>({bytes,kappa})));
  const fixed=kappa(Buffer.concat([data.subarray(0,offset),data.subarray(offset+stride*count)]));
  const leaves=Buffer.concat(Array.from({length:count},(_,i)=>
    Buffer.from(kappa(data.subarray(offset+i*stride,offset+(i+1)*stride)).split(':')[1],'hex'))).toString('base64');
  const name='matrix',bytes=count*stride;
  const catalog={root,shards:[{fixed,entries:[{name,start:offset,stride,leaves}]}]};
  const expected={root,catalog:identity(catalog),count};
  const w={source,name,offset,bytes,shape:[stride,count],address:identity({sha256:source,offset,bytes})};
  let closes=0;
  const open=(settings={})=>openCheckpoint(shards,catalog,expected,{
    capacity,check(){},close(){closes++;},async yield(){},
    read:(_,at,out)=>data.copy(out,0,at,at+out.length),...settings
  });
  return {w,shards,expected,catalog,data,open,closes:()=>closes};
}
test('the same verified backing serves partial and cross-leaf requests across bindings',async()=>{
  const {open,data,w,closes}=fixture();
  const files=await open();
  assert.equal(files.stats().fixedBytes,data.length-w.bytes);
  assert.equal(files.stats().verifiedLeaves,0);
  assert.deepEqual(Buffer.from(files.header(0,0,offset)),data.subarray(0,offset));
  assert.throws(()=>files.header(0,0,offset+1));
  assert.throws(()=>files.bind([]));
  assert.throws(()=>files.bind([{...w,shape:[1]}]));
  assert.throws(()=>files.bind([{...w,offset:0}]));
  const read=files.bind([w]);
  const target=new Uint8Array(10);
  assert.equal(read(w,stride-5,target.length,target),target);
  assert.deepEqual(Buffer.from(target),data.subarray(offset+stride-5,offset+stride+5));
  assert.equal(files.stats().verifiedLeafBytes,2*stride);
  const before=files.stats().transportBytes;
  assert.equal(files.bind([w])({...w},1,1)[0],data[offset+1]);
  assert.equal(files.stats().reuseProofBytes,1);
  assert.equal(files.stats().transportBytes,before+1);
  assert.throws(()=>read({...w,bytes:w.bytes+1},0,1));
  assert.throws(()=>read(w,w.bytes,1));
  assert.throws(()=>read(w,0,1,target));
  files.close();
  assert.throws(()=>read(w,0,1));
  assert.equal(closes(),1);
});
test('corruption outside a partial request refuses the whole leaf, clears output and revokes all clients',async()=>{
  const {open,w,data,closes}=fixture();
  const first=await open();
  first.bind([w])(w,0,stride);
  first.close();
  data[offset+stride-1]^=1;
  const files=await open();
  const read=files.bind([w]),other=files.bind([w]);
  const dst=new Uint8Array(8).fill(17);
  assert.throws(()=>read(w,0,dst.length,dst),/identity mismatch/);
  assert.ok(dst.every(v=>v===0));
  assert.equal(files.stats().verifiedLeaves,0);
  assert.throws(()=>other(w,stride,1));
  assert.equal(closes(),2);
});
test('fixed bytes, manifest, catalog, short transfers, capacity and cancellation fail closed',async()=>{
  const {open,data,shards,catalog,closes}=fixture();
  await assert.rejects(open({capacity:capacity-1}),/capacity/);
  await assert.rejects(open({read:()=>0}),/Short/);
  const controller=new AbortController();
  await assert.rejects(open({signal:controller.signal,yield(){controller.abort();}}),{name:'AbortError'});
  data[0]^=1;
  await assert.rejects(open(),/identity mismatch/);
  shards[0].bytes++;
  await assert.rejects(open(),/manifest/);
  shards[0].bytes--;
  catalog.shards[0].entries[0].start++;
  await assert.rejects(open(),/catalog/);
  assert.equal(closes(),6);
});
test('an addressed lease cannot grant a full file or reuse evidence after a same-size edit or cancellation',async()=>{
  const {shards,catalog,expected,w,data}=fixture();
  const dir=mkdtempSync(join(tmpdir(),'operand-')),path=join(dir,'weights');
  const controller=new AbortController();
  const open=()=>openAddressedOperands(shards,[path],catalog,expected,capacity,controller.signal);
  try{
    writeFileSync(path,data);
    const files=await open(),read=files.bind([w]);
    assert.equal(files.grant,undefined);
    read(w,0,stride);
    data[offset]^=1;
    writeFileSync(path,data);
    assert.throws(()=>read(w,0,stride),/Changed checkpoint/);
    assert.ok(files.signal.aborted);
    const next=await open();
    controller.abort();
    assert.ok(next.signal.aborted);
    assert.throws(()=>next.bind([w]));
  }finally{rmSync(dir,{recursive:true,force:true});}
});

import trial from '../prism/checkpoint-trial.json' with {type:'json'};
import prompt from '../prism/row-prompt.json' with {type:'json'};
import shared from '../prism/shared-provider.json' with {type:'json'};
import {product} from '../src/prism/qwen.mjs';
import catalog from '../prism/experts.json' with {type:'json'};
import manifest from '../prism/qwen.json' with {type:'json'};

test('the independent process resolves the saved prefix without reading weights or redoing projections',()=>{
  const {first,second,child,full,admission}=trial;
  assert.equal(trial.root,product.root);
  assert.equal(trial.catalog,product.catalog);
  assert.equal(trial.runtime,prompt.runtime);
  assert.equal(trial.reference,identity(prompt));
  const reference=prompt.samples.find(s=>s.prefix).boundaries;
  const indexed=catalog.shards.flatMap(s=>s.entries).reduce((n,e)=>n+e.stride*manifest.geometry.expert_count,0);
  assert.equal(full.costs.hashedBytes,product.size);
  for(const c of [admission.costs,child.admission.costs,shared.checkpoint]){
    assert.equal(c.fixedBytes+indexed,product.size);
    assert.equal(c.transportBytes,c.headerBytes+c.fixedBytes+c.requestedBytes);
    assert.equal(c.scratchBytes,capacity);
  }
  assert.ok(first.costs.verifiedLeaves>0);
  assert.equal(second.costs.verifiedLeafBytes,0);
  assert.equal(second.costs.reuseProofBytes,first.costs.verifiedLeafBytes);
  assert.equal(first.costs.requestedBytes,second.costs.requestedBytes);
  assert.ok(first.costs.verifiedLeafBytes<indexed);
  const {resumed}=child;
  assert.equal(resumed.restored.equivalent,second.retained.equivalent);
  assert.equal(resumed.restored.products,0);
  assert.equal(resumed.restored.reads,0);
  assert.ok(resumed.costs.verifiedLeaves>0);
  assert.equal(resumed.costs.reuseProofBytes,0);
  for(const stage of [first,second,resumed]){
    const expected=stage===resumed?reference.slice(1):reference;
    assert.equal(stage.answers.length,expected.length);
    for(const [i,answer] of stage.answers.entries())
      for(const key of ['position','successor','words','scores','token','products','hits'])
        assert.equal(answer[key],expected[i][key],key);
  }
  for(const record of [trial,child]){
    for(const attrs of record.attributes){
      assert.equal(attrs['vtensor.outcome'],'ok');
      assert.equal(attrs['prism.checkpoint.root'],product.root);
    }
  }
});
