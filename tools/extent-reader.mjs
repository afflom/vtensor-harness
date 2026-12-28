// Logical offsets always address authenticated source bytes. The frame
// index describes transport only. It never enters a tensor identity.
import {openSync,fstatSync,readSync,closeSync,readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {constants,zstdDecompressSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';

const natural=x=>Number.isSafeInteger(x)&&x>=0;
function frames(index,total,stored){
  const spans=[];
  let at=0,offset=0;
  for(const line of index.trimEnd().split('\n')){
    const [bytes,size,...rest]=line.split(' ').map(Number);
    assert.ok(!rest.length&&natural(bytes)&&natural(size)&&bytes&&size,'Invalid frame');
    spans.push(Object.freeze({at,offset,bytes,size}));
    at+=bytes;
    offset+=size;
    assert.ok(at<=total&&offset<=stored,'Excess frame');
  }
  assert.ok(at===total&&offset===stored,'Incomplete frame index');
  return Object.freeze(spans);
}
function locate(list,start){
  let lo=0,hi=list.length;
  while(lo<hi){
    const mid=lo+Math.floor((hi-lo)/2);
    if(list[mid].at<=start)lo=mid+1;
    else hi=mid;
  }
  return lo-1;
}
function fill(fd,offset,view){
  let done=0;
  while(done<view.byteLength){
    const n=readSync(fd,view,done,view.byteLength-done,offset+done);
    if(!n)throw Error('Truncated backing');
    done+=n;
  }
  return view;
}

export function openExtents(files,directory){
  const dir=resolve(directory),names=new Set(readdirSync(dir));
  const controller=new AbortController(),entries=new Map(),validated=new WeakSet();
  const stat=fd=>fstatSync(fd,{bigint:true});
  const stats={sourceBytes:0,transportBytes:0,decodedBytes:0,frames:0};
  let extent=0;
  function close(){
    controller.abort();
    for(const item of entries.values())closeSync(item.fd);
    entries.clear();
  }
  function current(item){
    const now=stat(item.fd),old=item.snapshot;
    if(now.ctimeNs!==old.ctimeNs||now.mtimeNs!==old.mtimeNs||now.size!==old.size){
      close();
      throw Error('Changed checkpoint');
    }
  }
  function check(){
    controller.signal.throwIfAborted();
    for(const item of entries.values())current(item);
  }
  function decode(item,frame){
    const data=fill(item.fd,frame.offset,Buffer.allocUnsafe(frame.size));
    const bytes=zstdDecompressSync(data,{maxOutputLength:frame.bytes,chunkSize:Math.max(frame.bytes,constants.Z_MIN_CHUNK)});
    assert.equal(bytes.length,frame.bytes);
    return bytes;
  }
  try{
    assert.ok(files.length);
    for(const {name,sha256,size} of files){
      assert.ok(natural(size)&&size&&!entries.has(sha256),'Invalid source');
      const candidates=[name,name+'.zst'].filter(n=>names.has(n));
      assert.equal(candidates.length,1,'Expected exactly one representation of '+name);
      const path=join(dir,candidates[0]);
      const item={name,path,fd:openSync(path,'r'),size};
      entries.set(sha256,item);
      const snapshot=item.snapshot=stat(item.fd);
      assert.ok(snapshot.isFile());
      const hash=createHash('sha256');
      if(candidates[0]===name){
        assert.equal(Number(snapshot.size),size);
        const scratch=Buffer.allocUnsafe(Math.max(extent,Number(snapshot.blksize)));
        for(let i=0;i<size;i+=scratch.length)
          hash.update(fill(item.fd,i,scratch.subarray(0,size-i)));
      }else{
        item.frames=frames(readFileSync(join(dir,name+'.map'),'utf8'),size,Number(snapshot.size));
        for(const f of item.frames){
          extent=Math.max(extent,f.bytes);
          hash.update(decode(item,f));
        }
      }
      assert.equal(hash.digest('hex'),sha256,'Incorrect decoded checkpoint '+name);
      current(item);
    }
    check();
  }catch(e){close();throw e;}
  function read(source,offset,length,target){
    controller.signal.throwIfAborted();
    const {sha256,offset:start,bytes}=source;
    const item=entries.get(sha256);
    assert.ok(item&&natural(start)&&natural(bytes)&&start+bytes<=item.size&&
      natural(offset)&&natural(length)&&length>0&&offset+length<=bytes,'Invalid source extent');
    if(!validated.has(source)){
      assert.equal(source.address,identity({sha256,offset:start,bytes}),'Unbound source');
      if(Object.isFrozen(source))validated.add(source);
    }
    current(item);
    const data=target??Buffer.allocUnsafe(length);
    assert.equal(data.byteLength,length);
    const begin=start+offset,end=begin+length;
    if(!item.frames){
      fill(item.fd,begin,data);
      stats.transportBytes+=length;
    }else{
      for(let i=locate(item.frames,begin);i<item.frames.length;i++){
        const frame=item.frames[i];
        if(frame.at>=end)break;
        // The unfinished portion belongs to the continuing sequential read.
        // Never fetch it twice at a row boundary.
        const partial=item.partial;
        const continuing=partial?.frame===frame&&begin===partial.next;
        const decoded=continuing?partial.decoded:decode(item,frame);
        if(!continuing){
          stats.transportBytes+=frame.size;
          stats.decodedBytes+=frame.bytes;
          ++stats.frames;
        }
        const from=Math.max(begin,frame.at);
        data.set(decoded.subarray(from-frame.at,end-frame.at),from-begin);
        item.partial=end<frame.at+frame.bytes&&end<start+bytes?{frame,decoded,next:end}:undefined;
      }
    }
    current(item);
    stats.sourceBytes+=length;
    return data;
  }
  if(extent)read.extent=extent;
  return {read,close,check,signal:controller.signal,stats:()=>({...stats}),
    // Child references inherit the authenticated open descriptions.
    // They never reopen a mutable pathname.
    layout:()=>Array.from(entries,([sha256,{fd,frames}])=>({sha256,fd,frames}))};
}
