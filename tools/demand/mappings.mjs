// A successful WILLNEED discloses source demand. It says nothing about
// completion of I/O or which requester a kernel charged for a page.
import assert from 'node:assert/strict';
import {basename} from 'node:path';
import catalog from '../../prism/experts.json' with {type:'json'};
import product from '../../prism/qwen.json' with {type:'json'};

export function inventory(table=catalog,model=product){
  assert.equal(table.root,model.root);
  assert.equal(table.shards.length,model.shards.length);
  const size=Buffer.from(table.root.split(':')[1],'hex').length;
  const payloads=new Map(),widths=[],extents=[];
  const shards=new Map();
  for(const [file,{entries}] of table.shards.entries()){
    const {bytes,url}=model.shards[file],name=basename(new URL(url).pathname);
    assert(!shards.has(name));
    const ends=new Map();
    shards.set(name,{file,bytes,ends});
    for(const {start,stride,leaves} of entries){
      const ids=Buffer.from(leaves,'base64');
      assert(size>0 && ids.length>0 && ids.length%size===0);
      assert(Number.isSafeInteger(stride)&&stride>0);
      for(let pos=0;pos<ids.length;pos+=size){
        const digest=ids.toString('hex',pos,pos+size);
        if(!payloads.has(digest)){
          payloads.set(digest,widths.length);
          widths.push(stride);
        }
        const id=payloads.get(digest);
        assert.equal(stride,widths[id]);
        const from=start+pos/size*stride,end=from+stride;
        assert(Number.isSafeInteger(end)&&from>=0&&end<=bytes&&!ends.has(end));
        ends.set(end,extents.length);
        extents.push({file,from,end,id});
      }
    }
  }
  return {shards,extents,widths};
}

// strace may split any syscall across interleaved lines. Restore its
// per-thread invocation order and refuse partial or ambiguous evidence.
function* calls(lines){
  const pending=new Map();
  for(const line of lines){
    if(!line)continue;
    const [,tid,part]=/^(\d+)\s+\d+\.\d+ (.*)$/.exec(line)??[];
    assert(tid,'missing trace identity');
    const resume=/^<\.\.\. (\w+) resumed>(.*)$/.exec(part);
    if(resume){
      const prior=pending.get(tid);
      assert(prior?.startsWith(resume[1]+'('),'unmatched trace resumption');
      pending.delete(tid);
      yield [tid,prior+resume[2]];
    }else if(part.endsWith('<unfinished ...>')){
      assert(!pending.has(tid));
      pending.set(tid,part.slice(0,-'<unfinished ...>'.length).trimEnd());
    }else yield [tid,part];
  }
  assert(!pending.size,'truncated trace');
}

export function mappings(text,page,table=inventory()){
  assert(Number.isSafeInteger(page)&&page>0);
  const workers=new Map(),parents=new Map();
  const trace=[...calls(text.split('\n'))];
  // Resolve shared address spaces independently of syscall completion
  // order. A newly created thread can run before clone returns.
  for(const [tid,call] of trace){
    const child=/^clone(?:3)?\(.*\bCLONE_THREAD\b.*\)\s+= (\d+)$/.exec(call);
    if(!child)continue;
    assert(!parents.has(child[1])&&child[1]!==tid,'ambiguous thread lifetime');
    parents.set(child[1],tid);
  }
  for(const [issuer,call] of trace){
    let tid=issuer;
    for(let generation=0;parents.has(tid);generation++){
      assert(generation<parents.size,'cyclic thread lineage');
      tid=parents.get(tid);
    }
    if(call.startsWith('mmap(')&&call.includes('.gguf>')){
      const match=/^mmap\(NULL, (\d+), PROT_READ, MAP_SHARED, \d+<(.+)>, 0\)\s+= (0x[\da-f]+)$/.exec(call);
      assert(match,'unrecognized checkpoint mapping');
      const shard=table.shards.get(basename(match[2]));
      assert.equal(shard?.bytes,Number(match[1]));
      const base=Number(match[3]);
      assert(Number.isSafeInteger(base+shard.bytes)&&base%page===0);
      if(!workers.has(tid))workers.set(tid,{maps:new Map(),sequence:[]});
      const {maps}=workers.get(tid);
      assert(!maps.has(shard.file));
      maps.set(shard.file,{base,shard,removed:[]});
    }
    const worker=workers.get(tid);
    if(worker&&call.startsWith('mmap(')&&call.includes('MAP_FIXED')){
      const m=/^mmap\((0x[\da-f]+), (\d+),/.exec(call);
      assert(m,'unknown fixed mapping');
      const a=Number(m[1]),b=a+Number(m[2]);
      for(const {base,shard,removed} of worker.maps.values()){
        if(base<b&&a<base+shard.bytes)removed.push([a,b]);
      }
    }
    if(worker&&call.startsWith('munmap(')){
      const m=/^munmap\((0x[\da-f]+), (\d+)\)\s+= 0$/.exec(call);
      assert(m,'unverified unmap');
      const a=Number(m[1]),b=a+Math.ceil(Number(m[2])/page)*page;
      for(const {base,shard,removed} of worker.maps.values()){
        if(base<b&&a<base+shard.bytes)removed.push([a,b]);
      }
    }
    if(!call.includes('MADV_WILLNEED'))continue;
    assert(worker,'unbound source request');
    worker.issuer??=issuer;
    assert.equal(worker.issuer,issuer,'source order spans multiple threads');
    const m=/^madvise\((0x[\da-f]+), (\d+), MADV_WILLNEED\)\s+= 0$/.exec(call);
    assert(m,'unsuccessful source advice');
    const a=Number(m[1]),b=a+Number(m[2]);
    const maps=[...worker.maps.values()].filter(({base,shard})=>base<=a&&b<=base+shard.bytes);
    assert.equal(maps.length,1);
    const [{base,shard,removed}]=maps;
    assert(!removed.some(([lo,hi])=>lo<b&&a<hi),'retired source mapping');
    const index=shard.ends.get(b-base),extent=table.extents[index];
    assert(extent&&base+Math.floor(extent.from/page)*page===a,'unresolved expert extent');
    worker.sequence.push(index);
  }
  assert(workers.size>0);
  return [...workers.values()].map(({maps,sequence})=>{
    assert.equal(maps.size,table.shards.size);
    return sequence;
  });
}
