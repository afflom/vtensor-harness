// A service reload is a single transfer between two instances of the same
// private user service. Never expose file names, slot actions or state over HTTP.
import {conversations} from '../prism/conversation.mjs';
import {serviceStore} from './session.mjs';
import {lstat,mkdir,readFile,rename,unlink,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {createVerifier} from '../prism/payload.mjs';
import {canonicalJson} from '../../node_modules/prism-code/src/archive.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {product} from '../prism/qwen.mjs';

const address=value=>kappa(Buffer.from(canonicalJson(value)));
const requireState=ok=>{if(!ok)throw Error('Invalid native continuation');};
function branchEvidence(result,total){
  const {branches,branch_bytes:bytes}=result;
  requireState(Number.isSafeInteger(branches)&&branches>=0&&Number.isSafeInteger(bytes)&&
    bytes>=0&&bytes<=total&&(branches===0)===(bytes===0));
  return {branches,branchBytes:bytes};
}
const exists=async path=>{
  try{return await lstat(path);}catch(error){if(error.code!=='ENOENT')throw error;}
};
async function remove(path){
  try{await unlink(path);}catch(error){if(error.code!=='ENOENT')throw error;}
}
async function privateDirectory(path){
  const info=await lstat(path);
  requireState(info.isDirectory()&&info.uid===process.getuid()&&!(info.mode&0o077));
}

// The exclusive sequence lease spans both queue operations. Use the
// worker lifetime so a disconnected client cannot interrupt retirement.
async function slotAction(backend,action,body){
  async function call(path,body){
    const response=await backend.send(path,body,backend.signal);
    const chunks=[];
    for await(const data of response)chunks.push(data);
    requireState(response.statusCode===200);
    await backend.waitIdle();
    return JSON.parse(Buffer.concat(chunks));
  }
  const slots=await call('/slots',null);
  requireState(slots.length===1&&Number.isSafeInteger(slots[0].id)&&slots[0].id>=0);
  const id=slots[0].id;
  const result=await call('/slots/'+id+'?action='+action,body);
  return {id,result};
}

export async function retire(backend,sdk){
  backend.transfer?.invalidate();
  await sdk.run('prism.continuation.retire',async span=>{
    const {id,result}=await slotAction(backend,'erase',{});
    requireState(result.id_slot===id&&Number.isSafeInteger(result.n_erased)&&result.n_erased>=0);
    span.continuation(result.n_erased,0);
  });
}

// Bind the admitted numerical worker and its libraries independently of
// the enclosing application version and packaging. Changed binaries require
// new compatibility evidence before they may consume the old encoding.
export async function handoff(config,entries,port,sdk,env=process.env){
  const root=env.XDG_RUNTIME_DIR,unit=env.RUNTIME_DIRECTORY;
  if(!root||!unit||resolve(dirname(unit))!==resolve(root)||unit!==join(root,product.id))return;
  await privateDirectory(root);
  await privateDirectory(unit);
  const dir=join(root,product.id+'-handoff-'+port);
  await mkdir(dir,{recursive:true,mode:0o700});
  await privateDirectory(dir);
  const binding=address({weights:product.root,context:product.context,
    entries:entries.filter(e=>e.path!=='bin/verify-stream').map(e=>[e.path,e.kappa]).sort()});
  const name='continuation.bin',payload=join(dir,name),commit=join(dir,'receipt');
  config.args.push('--slot-save-path',dir+'/');
  const disclose=conversations(product.root);
  let current,backend,pending;
  const ready=Promise.withResolvers();
  async function discard(){
    pending=undefined;
    await remove(commit);
    await remove(payload);
    await remove(commit+'.part');
  }
  async function digest(){
    const file=await lstat(payload);
    requireState(file.isFile()&&file.uid===process.getuid()&&file.nlink===1);
    const verifier=await createVerifier();
    for await(const chunk of createReadStream(payload))verifier.update(chunk);
    return {bytes:file.size,kappa:verifier.finish()};
  }
  const transfer=async action=>(await slotAction(backend,action,{filename:name})).result;
  return {
    store:await serviceStore(dir),
    async bind(provider){
      backend=provider;
      try{
        if(await exists(commit)){
          const {receipt,key}=JSON.parse(await readFile(commit,'utf8'));
          requireState(address(receipt)===key);
          if(receipt.binding===binding)pending=receipt;
          else await discard();
        }else await discard();
        ready.resolve(true);
      }finally{ready.resolve(false);}
    },
    invalidate(){current=undefined;},
    async begin(body,context=disclose(body,binding)){
      requireState(await ready.promise);
      current=undefined;
      const messages=body.messages;
      if(body.cache_prompt===false||!Array.isArray(messages)||!messages.length)return;
      const claim={length:messages.length,history:context.head.key,root:context.ancestor(1)};
      // A shared addressed input is evidence for restoring the candidate.
      // Only the worker's exact token comparison authorizes a KV reuse.
      const extension=pending&&messages.length>pending.length&&
        context.ancestor(pending.length)===pending.history;
      const fork=pending?.branches>0&&claim.root===pending.root;
      if(extension||fork){
        await sdk.run('prism.continuation.restore',async span=>{
          const proof=await digest();
          requireState(proof.bytes===pending.bytes&&proof.kappa===pending.kappa);
          const result=await transfer('restore');
          requireState(result.n_restored===pending.positions&&result.n_read===pending.bytes);
          const restored=branchEvidence(result,pending.bytes);
          requireState(restored.branches===pending.branches&&restored.branchBytes===pending.branchBytes);
          span.continuation(pending.positions,pending.bytes,restored);
          await discard();
        });
      }
      // The worker still compares exact token prefixes, including the
      // assistant's actual output and all template-dependent positions.
      return ()=>{current=claim;};
    },
    async close(reload){
      if(!reload||backend.signal.aborted)return discard();
      if(!current)return;
      await backend.waitIdle();
      await sdk.run('prism.continuation.retain',async span=>{
        await discard();
        const saved=await transfer('save');
        const proof=await digest();
        requireState(saved.n_written===proof.bytes&&saved.n_saved>0);
        const forks=branchEvidence(saved,proof.bytes);
        const receipt={binding,...current,positions:saved.n_saved,...proof,...forks};
        await writeFile(commit+'.part',JSON.stringify({key:address(receipt),receipt}),{mode:0o600,flag:'wx'});
        backend.signal.throwIfAborted();
        await rename(commit+'.part',commit);
        span.continuation(receipt.positions,receipt.bytes,forks);
      });
    },
  };
}
