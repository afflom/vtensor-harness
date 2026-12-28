import {createReadStream,openSync,fstatSync,readSync,closeSync} from 'node:fs';
import {setImmediate} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {openCheckpoint} from '../src/prism/checkpoint.mjs';
import {filenames} from './probe-browser.mjs';
import manifest from '../prism/qwen.json' with {type:'json'};

// The comparison supervisor is the sole grant issuer. Its children inherit
// duplicate read-only file descriptions, never filenames to reopen. This
// protocol is private to the probe and cannot admit a production session.
const stat=fd=>fstatSync(fd,{bigint:true});
const stamp=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].map(String);
function bindings(opened){
  const controller=new AbortController();
  function close(){
    controller.abort();
    for(const {fd} of opened.values())closeSync(fd);
    opened.clear();
  }
  function current(entry){
    if(!stamp(stat(entry.fd)).every((v,i)=>v===entry.stamp[i])){
      close();
      throw Error('Changed checkpoint');
    }
  }
  function check(){assert.ok(!controller.signal.aborted);for(const entry of opened.values())current(entry);}
  function read(w,offset,length,target){
    const entry=opened.get(w.source);
    assert.ok(entry&&Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(length)&&length>0&&
      Number.isSafeInteger(w.offset)&&w.offset>=0&&offset+length<=w.bytes&&
      w.offset+w.bytes<=entry.bytes);
    const data=target??Buffer.allocUnsafe(length);
    assert.equal(data.byteLength,length);
    for(let i=0;i<length;){
      const n=readSync(entry.fd,data,i,length-i,w.offset+offset+i);
      assert.ok(n>0);i+=n;
    }
    return data;
  }
  function grant(){
    check();
    const stdio=['inherit','inherit','inherit'];
    const receipts=Array.from(opened,([source,{fd,stamp}])=>({source,stamp,slot:stdio.push(fd)-1}));
    return {stdio,receipts};
  }
  return {read,check,close,signal:controller.signal,grant};
}

export function openShards(){
  return authenticateOperands(manifest.shards,filenames);
}

function openFiles(shards,paths){
  assert.ok(shards.length>0&&shards.length===paths.length);
  const opened=new Map(),files=bindings(opened);
  try{
    for(const [i,{bytes,sha256}] of shards.entries()){
      const fd=openSync(paths[i],'r');
      try{
        const snapshot=stat(fd);
        assert.equal(Number(snapshot.size),bytes);
        assert.ok(snapshot.isFile()&&!opened.has(sha256));
        opened.set(sha256,{fd,stamp:stamp(snapshot),bytes});
      }catch(error){closeSync(fd);throw error;}
    }
    return {opened,files};
  }catch(e){files.close();throw e;}
}

export function openAddressedOperands(shards,paths,catalog,expected,capacity,signal,fixed){
  const sources=shards.map(({sha256,bytes})=>({source:sha256,offset:0,bytes}));
  const {files}=openFiles(shards,paths);
  return openCheckpoint(shards,catalog,expected,{
    capacity,signal,fixed,yield:setImmediate,check:files.check,close:files.close,
    read:(i,at,out)=>files.read(sources[i],at,out.length,out).length
  });
}

export async function authenticateOperands(shards,paths){
  const {opened,files}=openFiles(shards,paths);
  try{
    for(const [i,{sha256}] of shards.entries()){
      const {fd}=opened.get(sha256);
      const digest=createHash('sha256');
      for await(const block of createReadStream(paths[i],{fd,autoClose:false,start:0}))
        digest.update(block);
      assert.equal(digest.digest('hex'),sha256);
      files.check();
    }
    return files;
  }catch(e){files.close();throw e;}
}

export function inheritedShards(receipts){
  return inheritOperands(manifest.shards,receipts);
}

export function inheritOperands(shards,receipts){
  assert.ok(receipts.length>0&&receipts.length===shards.length);
  const first=['stdin','stdout','stderr'].length;
  const opened=new Map(),files=bindings(opened);
  try{
    for(const [i,{bytes,sha256}] of shards.entries()){
      const {source,slot,stamp:expected}=receipts[i];
      assert.equal(slot,first+i);
      assert.equal(source,sha256);
      const snapshot=stat(slot);
      assert.ok(snapshot.isFile()&&snapshot.size===BigInt(bytes));
      assert.deepEqual(stamp(snapshot),expected);
      opened.set(source,{fd:slot,stamp:stamp(snapshot),bytes});
    }
    files.check();
    return files;
  }catch(e){files.close();throw e;}
}
