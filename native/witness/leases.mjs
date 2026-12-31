// A digest certifies content. Only an uninterrupted Linux read lease on
// that exact open description allows a different consumer to use it.
import {readFileSync,constants} from 'node:fs';
import {open,lstat,readFile,writeFile,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {attest} from '../activation/receipt.mjs';

const holders=new Set();
let installed=false;
function broken(){
  // Signals can coalesce. Check every description and never use absence
  // of a signal as proof that the generation is still protected.
  for(const holder of holders)holder.inspect();
}
function check(ok){if(!ok)throw Error('Invalid native continuation');}
export async function protect(bin,path,bytes,signal,control){
  signal?.throwIfAborted();
  if(!installed){process.on('SIGIO',broken);installed=true;}
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  let closed;
  function close(){
    holders.delete(holder);
    return closed??=file.close();
  }
  let acquired=false;
  function info(){
    if(closed||file.fd<0)return '';
    return readFileSync('/proc/self/fdinfo/'+file.fd,'utf8');
  }
  const active=text=>/^lock:\s+\d+:\s+LEASE\s+ACTIVE\s+READ\s+/m.test(text);
  const holder={inspect(){
    let state;
    try{state=info();}catch{state='';}
    if(acquired?active(state):!state.includes('BREAKING')&&state)return;
    // A paused verifier may itself still hold this open description.
    control?.revoke();
    void close().catch(()=>{});
  }};
  try{
    const before=await file.stat({bigint:true});
    check(before.isFile()&&before.nlink===1n&&before.uid===BigInt(process.getuid())&&
      before.size===BigInt(bytes));
    let changed=before.ctimeNs;
    async function validate(target){
      const after=await lstat(target??path,{bigint:true});
      check(after.isFile()&&after.nlink===1n&&after.uid===before.uid&&
        after.dev===before.dev&&after.ino===before.ino&&after.size===before.size&&
        after.mtimeNs===before.mtimeNs&&active(info()));
      if(target===undefined)check(after.ctimeNs===changed);
      else{
        // Only publication can rename the same, still leased inode.
        path=target;
        changed=after.ctimeNs;
      }
    }
    holders.add(holder);
    const proof=await attest(file,join(bin,'verify-stream'),bytes,signal,control);
    acquired=true;
    await validate();
    return {...proof,validate,close};
  }catch(error){await close();throw error;}
}

// A reader owns its restore interval. The provider owns the evidence and
// the descriptor, including between readers. A restart transfers demand
// and measured work only. Kernel authority must be re-established locally.
export function evidence(bin,dir,sdk,width){
  const claims=new Map(),queue=new Map(),tasks=new Set();
  const facts={verifiedBytes:0,retainedBytes:0,borrowedBytes:0,checks:0,borrows:0,
    prepared:0,promotions:0,suspensions:0,discharged:0};
  let busy=0,closing=false;
  const clock=()=>performance.now();
  function ticket(background){
    let child,waiting=false,needed=!background;
    function update(){
      if(!child||child.exitCode!==null||child.signalCode!==null)return;
      const paused=!needed&&!!busy;
      if(paused!==waiting&&child.kill(paused?'SIGSTOP':'SIGCONT')){
        waiting=paused;
        if(paused)facts.suspensions++;
      }
    }
    return {
      bind(p){child=p;update();p.once('close',()=>{child=undefined;});},
      revoke(){child?.kill('SIGKILL');},
      update,
      get needed(){return needed;},
      promote(){if(!needed){needed=true;facts.promotions++;update();}}
    };
  }
  function measure(path,bytes,signal,control,stage){
    return sdk.run('prism.continuation.verify',async span=>{
      const start=clock();
      const lease=await protect(bin,path,bytes,signal,control);
      const micros=Math.ceil((clock()-start)*1000);
      facts.checks++;
      facts.verifiedBytes+=bytes;
      span.proof?.(stage,bytes,micros);
      return {...lease,micros};
    });
  }
  function keep(key,claim,proof){
    claim.proof=proof;
    facts.retainedBytes+=proof.bytes;
    claims.set(key,claim);
  }
  function prepare(key,record,path,background){
    const control=ticket(background);
    const source=new AbortController();
    const claim={control,source};
    claims.set(key,claim);
    queue.delete(key);
    const task=measure(path,record.bytes,source.signal,control,background?'activation':'restore')
      .then(async proof=>{
        if(claims.get(key)!==claim||closing||proof.kappa!==record.kappa){
          await proof.close();
          throw Error('Invalid native continuation');
        }
        keep(key,claim,proof);
        if(background)facts.prepared++;
        return proof;
      }).finally(()=>{
        tasks.delete(task);
        pump();
      });
    claim.result=task;
    tasks.add(task);
    // A failed obligation stays failed until retirement. A future reader
    // receives the same refusal instead of silently retrying the payload.
    task.catch(()=>{});
    return task;
  }
  function pump(){
    if(closing||busy)return;
    while(tasks.size<width&&queue.size){
      const [key,{record,path}]=queue.entries().next().value;
      prepare(key,record,path,true);
    }
  }
  function adjust(){
    for(const {control} of claims.values())control?.update();
    pump();
  }
  async function release(key){
    queue.delete(key);
    const claim=claims.get(key);
    if(!claim)return;
    claims.delete(key);
    if(!claim.proof){
      claim.source.abort();
      await Promise.allSettled([claim.result]);
    }else{
      facts.retainedBytes-=claim.proof.bytes;
      await claim.proof.close();
    }
    facts.discharged++;
  }
  return {
    release,
    publish:(path,bytes,signal)=>measure(path,bytes,signal,undefined,'publish'),
    keep(key,proof){check(!claims.has(key));keep(key,{},proof);},
    resolve(key,record,path){
      const claim=claims.get(key);
      if(!claim)return prepare(key,record,path,false);
      if(!claim.proof){
        claim.control.promote();
        return claim.result;
      }
      facts.borrows++;
      facts.borrowedBytes+=record.bytes;
      return Promise.resolve(claim.proof);
    },
    stats(){return {...facts,queued:queue.size,inflight:tasks.size};},
    foreground(){
      ++busy;
      adjust();
      let open=true;
      return ()=>{if(open){open=false;--busy;adjust();}};
    },
    async start(records,file){
      const path=join(dir,'resume');
      const raw=await readFile(path,'utf8').catch(err=>{
        if(err.code!=='ENOENT')throw err;
      });
      if(!raw)return;
      const entries=JSON.parse(raw);
      check(Array.isArray(entries));
      for(const [key,micros] of entries){
        const record=records.get(key);
        if(!record)continue;
        check(Number.isSafeInteger(micros)&&micros>=0);
        if(record.evaluationMs*1000>micros)
          queue.set(key,{record,path:file(key,'bin'),micros});
      }
      pump();
    },
    async finish(reload,records,last){
      closing=true;
      const prices=new Map();
      for(const [key,claim] of claims){
        if(claim.proof&&(claim.consumed||key===last))prices.set(key,claim.proof.micros);
      }
      for(const [key,value] of queue)prices.set(key,value.micros);
      for(const pending of claims.values())if(!pending.proof)pending.source.abort();
      await Promise.all([...claims.keys()].map(release));
      const path=join(dir,'resume');
      await rm(path+'.part',{force:true});
      if(reload&&prices.size){
        const score=([key,cost])=>records.get(key).evaluationMs*1000-cost;
        const sorted=[...prices].filter(([k])=>records.has(k)).sort((a,b)=>score(b)-score(a));
        const part=path+'.part';
        await writeFile(part,JSON.stringify(sorted),{mode:0o600,flag:'wx'});
        await rename(part,path);
      }else await rm(path,{force:true});
    },
    consumed(key){const claim=claims.get(key);if(claim)claim.consumed=true;}
  };
}
