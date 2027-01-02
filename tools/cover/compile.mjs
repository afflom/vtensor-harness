import assert from 'node:assert/strict';
import {readFileSync,openSync,closeSync,readSync,fstatSync} from 'node:fs';
import {getDefaultHighWaterMark} from 'node:stream';
import {identity} from '../../src/prism/intent.mjs';
import {createVerifier,payloadKappa,payloadReady} from '../../src/prism/payload.mjs';
import {cover} from '../../prism/obligations/cover.mjs';
import {filenames} from '../probe-browser.mjs';
import {coordinate,directory} from '../loader/directory.mjs';
import {verify} from '../loader/proof.mjs';
import {validate} from '../extent-team/catalog.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import catalog from '../../prism/loader/catalog.json' with {type:'json'};
import queries from '../../prism/loader/coordinates.json' with {type:'json'};
import segments from '../../prism/segments/catalog.json' with {type:'json'};
import parts from '../../prism/extent-team/catalog.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};
await payloadReady;

export function bind(layout){
  validate(parts);
  assert.equal(layout.root,model.root);
  assert.equal(catalog.weights,layout.root);
  assert.equal(segments.key,parts.parent);
  assert.equal(catalog.fixedProof,parts.key);
  assert.deepEqual(layout.original.map(s=>s.size),model.shards.map(s=>s.bytes));
  assert.equal(layout.original.reduce((n,s)=>n+s.header,0),pin.headerBytes);
  assert.deepEqual(layout.output.map(s=>[s.name,s.size]),queries.sources);
  assert.equal(verify(queries),catalog.layout);
  const resolve=directory(catalog,payloadKappa);
  const {frames,jobs,...account}=cover(layout,segments.shards.map(s=>s.ranges),queries.requests,parts.transfer);
  const program=frames.map(({id,start,length,shard,offset})=>{
    const [name,size]=queries.sources[id];
    const key=coordinate(identity,catalog.modelKappa,model.root,name,size,start,length);
    const digest=resolve(key);
    assert(digest);
    return {shard,start:offset,bytes:length,digest};
  });
  const binding={layout:identity(layout),parent:parts.key,delivery:catalog.key,relation:identity(program),
    frames:program.length,coordinates:catalog.coordinates,...account};
  return {program,jobs,binding};
}

// Each byte is read once. The original fixed proof and every overlapping
// receiver interval consume the same stream. No prepared source file is emitted.
export async function derive(layout){
  const {program,jobs,binding}=bind(layout);
  const scratch=Buffer.allocUnsafe(getDefaultHighWaterMark(false));
  const full=await createVerifier(),free=[];
  const output=jobs.map((job,coordinate)=>({...job,coordinate}));
  for(const [shard,{ranges,kappa}] of segments.shards.entries()){
    const entries=[...program,...output].filter(s=>s.shard===shard).sort((a,b)=>a.start-b.start);
    const fd=openSync(filenames[shard],'r');
    try{
      const before=fstatSync(fd,{bigint:true});
      assert.equal(before.size,BigInt(model.shards[shard].bytes));
      full.begin();
      let i=0;
      const active=new Map();
      for(const [start,end] of ranges){
        let cursor=start;
        while(cursor<end){
          while(entries[i]?.start===cursor){
            const state=free.pop()??await createVerifier();
            state.begin();
            active.set(entries[i++],state);
          }
          assert(active.size);
          let limit=Math.min(end,entries[i]?.start??end,cursor+scratch.length);
          for(const job of active.keys())limit=Math.min(limit,job.start+job.bytes);
          assert(limit>cursor);
          const count=readSync(fd,scratch,0,limit-cursor,cursor);
          assert(count>0);
          const chunk=scratch.subarray(0,count);
          full.update(chunk);
          cursor+=count;
          for(const [job,state] of active){
            state.update(chunk);
            if(cursor===job.start+job.bytes){
              const digest=state.finish();
              if(Object.hasOwn(job,'coordinate'))job.kappa=digest;
              else assert.equal(digest,job.digest,'Physical payload differs from loader commitment');
              active.delete(job);
              free.push(state);
            }
          }
        }
        assert.equal(active.size,0);
      }
      assert.equal(i,entries.length);
      assert.equal(full.finish(),kappa);
      const after=fstatSync(fd,{bigint:true});
      for(const key of ['size','mtimeNs','ctimeNs','dev','ino'])assert.equal(after[key],before[key]);
    }finally{closeSync(fd);}
  }
  const body={binding,jobs:output.sort((a,b)=>b.bytes-a.bytes)};
  return {...body,key:identity(body)};
}
export function verifyCover(layout,{key,...body}){
  const {binding,jobs}=bind(layout);
  assert.equal(identity(body),key);
  assert.deepEqual(binding,body.binding);
  assert.deepEqual(body.jobs.map(({kappa,...job})=>{
    assert.match(kappa,/^blake3:[0-9a-f]{64}$/);
    return job;
  }),jobs.map((job,coordinate)=>({...job,coordinate})).sort((a,b)=>b.bytes-a.bytes));
  return key;
}
if(import.meta.main){
  const layout=JSON.parse(readFileSync(process.argv[2]));
  const result=await derive(layout);
  console.log(verifyCover(layout,result),result.binding);
  writeRecord(process.argv[3],result);
}
