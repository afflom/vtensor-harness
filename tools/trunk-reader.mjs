import {createReadStream,openSync,fstatSync,readSync,closeSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {filenames} from './probe-browser.mjs';
import manifest from '../prism/qwen.json' with {type:'json'};

// Hold the authenticated file descriptions, including across path renames.
// The caller owns the revocation signal. Never silently reopen a replacement.
export async function openShards(){
  const opened=new Map(),controller=new AbortController();
  const stat=fd=>fstatSync(fd,{bigint:true});
  function close(){
    controller.abort();
    for(const {fd} of opened.values())closeSync(fd);
    opened.clear();
  }
  function current(entry){
    const now=stat(entry.fd),then=entry.snapshot;
    if(now.ctimeNs!==then.ctimeNs||now.mtimeNs!==then.mtimeNs||now.size!==then.size){
      close();
      throw Error('Changed checkpoint');
    }
  }
  try{
    for(const [i,{bytes,sha256}] of manifest.shards.entries()){
      const fd=openSync(filenames[i],'r');
      const entry={fd,snapshot:stat(fd)};
      opened.set(sha256,entry);
      assert.equal(Number(entry.snapshot.size),bytes);
      const digest=createHash('sha256');
      for await(const block of createReadStream(filenames[i],{fd,autoClose:false,start:0}))
        digest.update(block);
      assert.equal(digest.digest('hex'),sha256);
      current(entry);
    }
  }catch(e){close();throw e;}
  function check(){assert.ok(!controller.signal.aborted);for(const entry of opened.values())current(entry);}
  function read(w,offset,length,target){
    const entry=opened.get(w.source);
    assert.ok(entry&&offset>=0&&offset+length<=w.bytes);
    const data=target??Buffer.allocUnsafe(length);
    assert.equal(data.byteLength,length);
    for(let i=0;i<length;){
      const n=readSync(entry.fd,data,i,length-i,w.offset+offset+i);
      assert.ok(n>0);i+=n;
    }
    return data;
  }
  return {read,check,close,signal:controller.signal};
}
