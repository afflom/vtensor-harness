// Observe the actual worker messages only during checkpoint admission.
// The timed trials never install this instrumentation.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {validate} from './catalog.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import catalog from '../../prism/extent-team/catalog.json' with {type:'json'};

async function exercise(verify,blobs,model,position){
  let created=0,retired=0,peak=0,reads=0,bytes=0;
  const original=Worker;
  window.Worker=class extends original{
    constructor(...args){super(...args);created++;peak=Math.max(peak,created-retired);}
    postMessage(message,...rest){
      if(!(message instanceof Blob))throw Error('Unexpected verifier input');
      reads++;bytes+=message.size;
      super.postMessage(message,...rest);
    }
    terminate(){retired++;super.terminate();}
  };
  function open(sources,signal){
    return verify({url:model.shards[0].url,
      files:model.shards.map(s=>({size:s.bytes,metadata:{originalURL:s.url}})),
      size:model.shards.reduce((a,s)=>a+s.bytes,0),open:async()=>sources},signal);
  }
  const immutable=blobs.map(blob=>blob.slice());
  const active=new AbortController();
  const first=open(immutable,active.signal).then(()=>{throw Error('Withdrawal failed');},e=>e.name);
  const survivor=open(immutable);
  await Promise.resolve();
  active.abort();
  const outcome=await first;
  const snapshot=await survivor;
  const shared={created,retired,peak,reads,bytes};
  await open(immutable);
  const repeated=reads-shared.reads;
  let start=reads;
  await open(blobs);
  const fresh=reads-start;
  start=reads;
  await open(blobs);
  const reopened=reads-start;
  const changed=immutable.slice(),{shard,offset}=position;
  const blob=changed[shard],one=new Uint8Array(await blob.slice(offset,offset+1).arrayBuffer());
  one[0]^=1;
  changed[shard]=new Blob([blob.slice(0,offset),one,blob.slice(offset+1)]);
  const refusal=await open(changed).then(()=>{throw Error('Mutation accepted');},e=>e.message);
  const failed={created,retired};
  start=reads;
  const restored=await open(blobs);
  const recovered=reads-start;
  if(restored.root!==snapshot.root)throw Error('Wrong recovery root');
  return {failed,recovered,available:navigator.hardwareConcurrency,root:snapshot.root,verified:snapshot.verifiedBytes,
    shared,repeated,fresh,reopened,outcome,refusal,created,retired,peak};
}
const jobs=validate(catalog);
const last=jobs.reduce((a,b)=>a.coordinate>b.coordinate?a:b);
const position={shard:last.shard,offset:last.start+last.bytes-1};
const url=new URL('../probe-browser.mjs?extent-team',import.meta.url);
const hook=registerHooks({load(path,context,next){
  const r=next(path,context);
  if(path!==url.href)return r;
  const s=Buffer.from(r.source).toString();
  const key='const snapshot = await verifiedSnapshot({';
  assert.equal(s.split(key).length,2);
  return {...r,source:s.replace(key,()=>`return (${exercise})(verifiedSnapshot,blobs,model,${JSON.stringify(position)});\n`+key)};
}});
const {probeBrowser}=await import(url).finally(()=>hook.deregister());
const build=resolve(process.argv[2]);
const artifact=readFileSync(join(build,'esm/wasm/wllama.wasm'));
const {output}=await probeBrowser({build,artifact});
const startup=identity(readFileSync(join(build,'examples/main/overlay/src/lib/wllama/startup.mjs'),'utf8'));
writeRecord(process.argv[3],{startup,position,...output});
console.log(output);
