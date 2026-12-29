// A worker holds one live sequence. The provider owns the independently
// verified continuations. No slot method, path or coordinate is public.
import {conversations} from '../prism/conversation.mjs';
import {serviceStore} from './session.mjs';
import {chmod,lstat,mkdir,readFile,readdir,rename,statfs,unlink,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {createVerifier} from '../prism/payload.mjs';
import {canonicalJson} from '../../node_modules/prism-code/src/archive.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {capacity} from '../host/capacity.mjs';
import {randomUUID} from 'node:crypto';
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

async function call(backend,path,body){
  const response=await backend.send(path,body,backend.signal);
  const chunks=[];
  for await(const data of response)chunks.push(data);
  requireState(response.statusCode===200);
  await backend.waitIdle();
  return JSON.parse(Buffer.concat(chunks));
}

async function slot(backend,extent=false){
  const slots=await call(backend,extent?'/slots?prism=extent':'/slots',null);
  requireState(slots.length===1&&Number.isSafeInteger(slots[0].id)&&slots[0].id>=0);
  return slots[0];
}
async function slotAction(backend,action,body,{id}={}){
  if(id===undefined)({id}=await slot(backend));
  const result=await call(backend,'/slots/'+id+'?action='+action,body);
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

// The serializer exposes only complete recurrent states. A matching
// substring between two cuts cannot be used as a causal predecessor.
function coordinates(tokens,authority){
  requireState(Array.isArray(tokens)&&tokens.every(t=>Number.isSafeInteger(t)&&t>=0&&t===(t|0)));
  const bytes=Buffer.from(Int32Array.from(tokens).buffer);
  const computed=new Map();
  return positions=>{
    requireState(Number.isSafeInteger(positions)&&positions>0&&positions<=tokens.length);
    if(!computed.has(positions)){
      const prefix=bytes.subarray(0,positions*Int32Array.BYTES_PER_ELEMENT);
      computed.set(positions,address({authority,positions,encoding:kappa(prefix)}));
    }
    return computed.get(positions);
  };
}
function extent(snapshot,claim){
  const {bytes,tokens,cuts}=snapshot;
  requireState(Number.isSafeInteger(bytes)&&bytes>0&&Array.isArray(cuts));
  const coordinate=coordinates(tokens,claim.owner);
  return {...claim,bytes,positions:tokens.length,
    cuts:[...new Set([...cuts,tokens.length])].sort((a,b)=>a-b)
      .map(positions=>({positions,key:coordinate(positions)}))};
}
function useful(record,coordinate,length){
  // Serialized state does not contain live logits. A proper extension
  // still has at least one input to evaluate after the restored cut.
  return record.cuts.findLast(c=>c.positions<length&&coordinate(c.positions)===c.key)?.positions??0;
}

async function digest(path){
  const file=await lstat(path);
  requireState(file.isFile()&&file.uid===process.getuid()&&file.nlink===1);
  const verifier=await createVerifier();
  for await(const chunk of createReadStream(path))verifier.update(chunk);
  return {bytes:file.size,kappa:verifier.finish()};
}

// Each file belongs to one committed receipt. The address covers the
// verified payload, causal coordinates, owner, template and numerical ABI.
function registry(dir,binding,sdk){
  const records=new Map();
  const file=(key,extension)=>join(dir,key+'.'+extension);
  async function discard(key){
    records.delete(key);
    await remove(file(key,'json'));
    await remove(file(key,'bin'));
  }
  async function open(){
    const names=await readdir(dir);
    for(const name of names){
      if(!/^state-[a-f0-9]+\.json$/.test(name))continue;
      const key=name.slice(0,-5);
      const record=JSON.parse(await readFile(file(key,'json'),'utf8'));
      requireState(key===nameOf(record));
      if(record.binding===binding)records.set(key,record);
      else await discard(key);
    }
    // Only this private provider may create staging files. Leave the
    // Responses store and unrelated entries untouched.
    for(const name of names){
      if(/^pending-[a-f0-9-]+\.(bin|json)$/.test(name)||
          (/^state-[a-f0-9]+\.bin$/.test(name)&&!records.has(name.slice(0,-4))))
        await remove(join(dir,name));
    }
  }
  const nameOf=record=>'state-'+address(record).split(':')[1];
  async function place(candidate,pinned){
    const {bavail,bsize}=await statfs(dir);
    let available=Math.min(bavail*bsize,capacity().bytes);
    const blocks=n=>Math.ceil(n/bsize)*bsize;
    const charge=r=>blocks(r.bytes)+blocks(Buffer.byteLength(JSON.stringify(r)));
    const needed=charge(candidate);
    const value=r=>r.evaluationMs/charge(r);
    const victims=[];
    for(const [key,item] of [...records].sort((a,b)=>value(a[1])-value(b[1]))){
      if(key===pinned)continue;
      if(available>=needed||value(item)>=value(candidate))break;
      available+=charge(item);
      victims.push(key);
    }
    if(available<needed)return false;
    for(const key of victims)await discard(key);
    return true;
  }
  async function publish(backend,claim,snapshot,pinned){
    const planned=extent(snapshot,claim);
    await sdk.run('prism.continuation.retain',async span=>{
      const {owner,history}=planned;
      const equivalent=[...records.values()].some(r=>r.owner===owner&&r.history===history&&
        r.positions===planned.positions&&r.cuts.length===planned.cuts.length&&
        r.cuts.every((c,i)=>c.key===planned.cuts[i].key));
      if(equivalent){span.placement('resident',planned.positions);return;}
      const part='pending-'+randomUUID();
      const payload=file(part,'bin'),commit=file(part,'json');
      // Reserve file blocks for both the representation and the receipt.
      const quote={...planned,binding,branches:snapshot.cuts.length,branchBytes:planned.bytes,
        kappa:binding};
      if(!await place(quote,pinned)){span.placement('capacity',planned.positions);return;}
      try{
        const {result:saved}=await slotAction(backend,'save',{filename:part+'.bin'},snapshot);
        requireState(saved.n_saved===planned.positions&&saved.n_written===planned.bytes);
        await chmod(payload,0o600);
        const proof=await digest(payload);
        requireState(proof.bytes===planned.bytes);
        const forks=branchEvidence(saved,proof.bytes);
        requireState(forks.branches===snapshot.cuts.length);
        const record={...planned,binding,...proof,...forks};
        const key=nameOf(record);
        await writeFile(commit,JSON.stringify(record),{mode:0o600,flag:'wx'});
        backend.signal.throwIfAborted();
        await rename(payload,file(key,'bin'));
        try{await rename(commit,file(key,'json'));}
        catch(error){await remove(file(key,'bin'));throw error;}
        records.set(key,record);
        span.continuation(record.positions,record.bytes,forks);
      }finally{
        await remove(commit);
        await remove(payload);
      }
    });
  }
  async function restore(backend,key,positions){
    const record=records.get(key);
    await sdk.run('prism.continuation.restore',async span=>{
      const proof=await digest(file(key,'bin'));
      requireState(proof.bytes===record.bytes&&proof.kappa===record.kappa);
      const {result}=await slotAction(backend,'restore',{filename:key+'.bin'});
      requireState(result.n_restored===record.positions&&result.n_read===record.bytes);
      const restored=branchEvidence(result,record.bytes);
      requireState(restored.branches===record.branches&&restored.branchBytes===record.branchBytes);
      span.continuation(record.positions,record.bytes,restored);
      span.placement('restore',positions);
    });
  }
  // Serialize placement decisions, never inference or client delivery.
  let tail=Promise.resolve();
  function exclusive(task){
    const operation=tail.then(task);
    tail=operation.then(()=>{},()=>{});
    return operation;
  }
  return {open,records,discard,restore,publish,exclusive};
}

// A foreground process owns its private unpack directory. The user
// service additionally owns a private runtime directory across reloads.
export async function handoff(config,entries,port,sdk,env=process.env){
  const root=env.XDG_RUNTIME_DIR,unit=env.RUNTIME_DIRECTORY;
  const service=root&&unit&&resolve(dirname(unit))===resolve(root)&&unit===join(root,product.id);
  if(!service&&!config.cwd)return;
  if(service){await privateDirectory(root);await privateDirectory(unit);}
  const sessions=service&&join(root,product.id+'-handoff-'+port);
  if(service){
    await mkdir(sessions,{recursive:true,mode:0o700});
    await privateDirectory(sessions);
    // Incompatible single-slot receipts must not survive migration.
    for(const name of ['receipt','receipt.part','continuation.bin'])await remove(join(sessions,name));
  }
  const dir=service?join(unit,'sequences-'+port):join(dirname(config.cwd),'sequences');
  await mkdir(dir,{recursive:true,mode:0o700});
  await privateDirectory(dir);
  const binding=address({weights:product.root,context:product.context,
    entries:entries.filter(e=>e.path!=='bin/verify-stream').map(e=>[e.path,e.kappa]).sort()});
  const disclose=conversations(product.root);
  const pool=registry(dir,binding,sdk);
  await pool.open();

  function attach(launch,primary){
    launch.args.push('--slot-save-path',dir+'/');
    let backend,current;
    async function park(){
      if(!current)return;
      const prior=current;
      await pool.exclusive(async()=>{
        await backend.waitIdle();
        await pool.publish(backend,prior,await slot(backend,true));
      });
      current=undefined;
    }
    return {
      park,
      invalidate(){current=undefined;},
      async bind(provider){
        backend=provider;
      },
      async begin(body,context=disclose(body,binding)){
        const messages=body.messages;
        if(body.cache_prompt===false||!Array.isArray(messages)||!messages.length){
          current=undefined;
          return;
        }
        const claim={owner:context.owner,template:context.template,length:messages.length,
          history:context.head.key,root:context.ancestor(1)};
        const previous=current;
        current=undefined;
        const extendsClaim=r=>r.owner===claim.owner&&r.template===claim.template&&
          claim.length>r.length&&context.ancestor(r.length)===r.history;
        const applicable=r=>extendsClaim(r)||(r.owner===claim.owner&&r.template===claim.template&&
          r.branches>0&&r.root===claim.root);
        await pool.exclusive(async()=>{
          const candidates=[...pool.records].filter(([,record])=>applicable(record));
          // When there is only a live extension the native decoder already
          // performs the comparison. Avoid rendering that template twice.
          if(!candidates.length&&(!previous||extendsClaim(previous)))return;
          const live=previous&&await slot(backend,true);
          if(!candidates.length){
            await pool.publish(backend,previous,live);
            return;
          }
          const {prompt}=await call(backend,'/apply-template',body);
          requireState(typeof prompt==='string');
          const {tokens}=await call(backend,'/tokenize',{content:prompt,add_special:true,parse_special:true});
          const coordinate=coordinates(tokens,claim.owner);
          let positions=live&&previous.owner===claim.owner?
            useful(extent(live,previous),coordinate,tokens.length):0;
          let selected;
          for(const [key,record] of candidates){
            const count=useful(record,coordinate,tokens.length);
            if(count>positions||(selected&&count===positions&&record.bytes<pool.records.get(selected).bytes)){
              positions=count;
              selected=key;
            }
          }
          if(!selected){
            if(live&&positions<live.tokens.length)await pool.publish(backend,previous,live);
            return;
          }
          if(live)await pool.publish(backend,previous,live,selected);
          await pool.restore(backend,selected,positions);
        });
        const start=performance.now();
        return ()=>{current={...claim,evaluationMs:performance.now()-start};};
      },
      async close(reload){
        if(reload&&!backend.signal.aborted)return park();
        current=undefined;
        if(primary)await pool.exclusive(async()=>{
          for(const key of pool.records.keys())await pool.discard(key);
        });
      }
    };
  }
  return Object.assign(attach(config,true),{
    store:service?await serviceStore(sessions):undefined,
    attach:launch=>attach(launch,false)
  });
}
