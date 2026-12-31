// Exercise the real Linux interval after mm teardown and before the host
// event loop has consumed the child's exit notification. No wall-clock wait
// determines the order. The fixture owns the short-lived child and pipes.
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve(process.argv[2]);
const {workspaces}=await import(join(root,'src/host/workspace.mjs'));
const {workingSet,capacity}=await import(join(root,'src/host/capacity.mjs'));
const child=spawn(process.execPath,['-e',"process.stdin.resume();process.stdout.write('ready');"]);
const done=once(child,'exit');
const event=once(child.stdout,'data');
const pool=workspaces();
const primary=pool.open(),peer=pool.open();
const measure=pid=>workingSet(readFileSync('/proc/'+pid+'/smaps','utf8'),0,0);
let samples=0;
primary.bind(()=>measure(process.pid));
peer.bind(()=>{samples++;return measure(child.pid);});
child.once('exit',()=>peer.close());
await event;
try{
  const width=capacity().threads;
  const minimum=measure(child.pid).live;
  const target=capacity().bytes;
  const first=primary.request(minimum,target,width);
  primary.commit(first.granted,minimum,width);
  if(process.argv[3]==='control')assert.equal(peer.retire,undefined);
  else peer.retire();
  const before=samples;
  child.kill('SIGTERM');
  // The JS exit callback cannot run between these synchronous observations.
  while(!/^State:\s+Z/m.test(readFileSync('/proc/'+child.pid+'/status','utf8'))){}
  const request=()=>primary.request(minimum,target,width);
  if(process.argv[3]==='control'){
    assert.throws(request,/Invalid worker memory evidence/);
    assert(samples>before);
  }else{
    assert.throws(()=>peer.request(minimum,target,width),/retired/);
    const next=request();
    primary.commit(next.granted,minimum,width);
    assert.equal(samples,before);
  }
  console.log(JSON.stringify({exitCallbackPending:child.exitCode===null,lateSamples:samples-before}));
}finally{
  child.stdin.end();
  await done;
  primary.close();
}
