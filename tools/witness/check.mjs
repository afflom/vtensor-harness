// Hold the verifier at the actual helper dispatch. No polling or guessed
// sleep decides when the two subscribers arrive.
import {mkdtemp,open,readFile,writeFile,rename,rm,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {syncBuiltinESMExports} from 'node:module';
import cp from 'node:child_process';
import assert from 'node:assert/strict';
import precedent from '../../prism/overlap/upgrade.json' with {type:'json'};

const tree=resolve(process.argv[2]),bin=join(tree,'.local/build/native/build/bin');
const {evidence}=await import(join(tree,'native/witness/leases.mjs'));
const {createVerifier}=await import(join(tree,'src/prism/payload.mjs'));
const {createReadStream}=await import('node:fs');
const dir=await mkdtemp(join(tmpdir(),'prism-lease-'));
const {spawn}=cp;
const spans=[],stage=Promise.withResolvers(),go=Promise.withResolvers(),suspended=Promise.withResolvers();
let paused=false;
const sdk={async run(name,execute){
  if(paused){stage.resolve();await go.promise;}
  return execute({proof:(kind,bytes,micros)=>spans.push({kind,bytes,micros})});
}};
const file=key=>join(dir,key+'.bin');
const key='generation',path=file(key),bytes=precedent.saved.bytes;
const write=async p=>{const fd=await open(p,'wx',0o600);try{await fd.truncate(bytes);}finally{await fd.close();}};
const records=new Map();
let active;
try{
  await write(path);
  const before=performance.now();
  const verifier=await createVerifier();
  for await(const chunk of createReadStream(path))verifier.update(chunk);
  const kappa=verifier.finish();
  const controlMicros=Math.ceil((performance.now()-before)*1000);
  const record={bytes,kappa,evaluationMs:precedent.first.elapsedMs};
  records.set(key,record);
  const first=active=evidence(bin,dir,sdk,1);
  const lease=await first.publish(path,bytes);
  assert.equal(lease.kappa,kappa);
  first.keep(key,lease);
  for(const call of ['a','b']){
    const proof=await first.resolve(key,record,path);
    await proof.validate();
    assert.equal(proof,lease,call);
    first.consumed(key);
  }
  // A distinct inode can hold identical bytes. Before any write breaks
  // the original lease, ensure the name no longer resolves to the proof.
  await rename(path,path+'.published');
  await write(path);
  await assert.rejects(lease.validate());
  await rm(path);
  await rename(path+'.published',path);
  await lease.validate(path);
  const initial=first.stats();
  assert.equal(initial.borrows,2);
  assert.equal(initial.verifiedBytes,bytes);
  assert.equal(initial.retainedBytes,bytes);
  await first.finish(true,records,key);
  await assert.rejects(lease.validate());
  assert.equal(first.stats().retainedBytes,0);
  const resume=JSON.parse(await readFile(join(dir,'resume')));
  assert.deepEqual(resume,[[key,lease.micros]]);
  // Include an unprofitable representation and an undisclosed one.
  records.set('expensive',{...record,evaluationMs:0});
  records.set('unknown',record);
  await writeFile(join(dir,'resume'),JSON.stringify([...resume,['expensive',lease.micros]]));
  const second=active=evidence(bin,dir,sdk,1);
  cp.spawn=(...args)=>{
    const child=spawn(...args);
    const kill=child.kill.bind(child);
    child.kill=signal=>{
      const ok=kill(signal);
      if(signal==='SIGSTOP'&&ok)suspended.resolve();
      return ok;
    };
    return child;
  };
  syncBuiltinESMExports();
  paused=true;
  await second.start(records,file);
  await stage.promise;
  const release=second.foreground();
  go.resolve();
  await suspended.promise;
  const one=second.resolve(key,record,path),two=second.resolve(key,record,path);
  const [a,b]=await Promise.all([one,two]);
  assert.equal(a,b);
  assert.equal(a.kappa,kappa);
  await a.validate();
  release();
  const restored=second.stats();
  assert.equal(restored.checks,1);
  assert.equal(restored.suspensions,1);
  assert.equal(restored.promotions,1);
  assert.equal(restored.queued,0);
  assert.equal(restored.inflight,0);
  // A real writer breaks the lease. A shortened file and then a new
  // inode of the original length must both be refused.
  await writeFile(path,'mutation');
  await assert.rejects(a.validate());
  await rename(path,path+'.old');
  await write(path);
  await assert.rejects(a.validate());
  await second.finish(false,records);
  assert.equal(second.stats().retainedBytes,0);
  assert(!(await readdir(dir)).includes('resume'));
  console.log(JSON.stringify({bytes,kappa,controlMicros,spans,initial,restored,closed:second.stats()}));
}finally{
  go.resolve();
  cp.spawn=spawn;syncBuiltinESMExports();
  await active?.finish(false,records);
  await rm(dir,{recursive:true,force:true});
}
