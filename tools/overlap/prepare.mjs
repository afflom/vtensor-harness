// Lower the existing serializer into a slot producer, a physical placement
// reservation, and independently joinable immutable evidence. The numerical
// ABI and the exact prefix and payload verifiers are inherited verbatim.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {patchSet} from '../release-contract.mjs';
import parent from '../../prism/cohort/result.json' with {type:'json'};
import model from '../../prism/harness-model.json' with {type:'json'};
assert.equal(model.modelKappa,parent.build.modelKappa);
assert.equal(patchSet(),parent.build.patchKappa);
const file='src/native/handoff.mjs';
let code=readFileSync(file,'utf8');
function lower(match,body){
  assert.equal(code.split(match).length,2,String(match));
  code=code.replace(match,()=>body);
}
lower('  const costs={write:',`  const pending=new Set(),writes=new Map(),producers=new Map();
  // An independent subscriber may withdraw without cancelling the
  // producer or releasing another consumer's claim on it.
  async function observe(promise,signal){
    signal.throwIfAborted();
    const stop=Promise.withResolvers();
    const cancel=()=>stop.reject(signal.reason);
    signal.addEventListener('abort',cancel,{once:true});
    try{return await Promise.race([promise,stop.promise]);}
    finally{signal.removeEventListener('abort',cancel);}
  }
  // Disclose a producer before yielding the worker. Unknown cuts authorize
  // no borrow. Track the slot barrier separately from proof publication.
  function track(claim,capture,execute){
    const released=Promise.withResolvers();
    const op={claim,projection:Promise.resolve().then(capture),released:released.promise};
    pending.add(op);
    released.promise.catch(()=>{});
    op.done=op.projection.then(async ready=>{
      if(ready)await execute(ready,released.resolve);
      return ready;
    }).catch(error=>{released.reject(error);throw error;})
      .finally(()=>{pending.delete(op);released.resolve();});
    op.done.catch(()=>{}); // Joined by the owning generation, including shutdown.
    return op;
  }
  // Only a proven superior predecessor can put a consumer behind a writer.
  async function improve(offers,applies,coordinate,length,best,signal){
    for(const record of records.values())if(applies(record))
      best=Math.max(best,useful(record,coordinate,length));
    const claims=await Promise.all(offers.map(async op=>{
      const ready=await observe(op.projection,signal);
      if(!ready)return;
      const record={...ready.plan,branches:ready.snapshot.cuts.length};
      if(!applies(record))return;
      const positions=useful(record,coordinate,length);
      if(positions>best)return {op,positions};
    }));
    const ordered=claims.filter(Boolean).sort((a,b)=>b.positions-a.positions);
    for(const {op,positions} of ordered){
      if(positions<=best)break;
      await observe(op.done,signal);
      for(const record of records.values())if(applies(record))
        best=Math.max(best,useful(record,coordinate,length));
    }
  }
  const costs={write:`);
lower('    let available=Math.min(bavail*bsize,capacity().bytes);',`    let available=Math.min(bavail*bsize,capacity().bytes);
    for(const reservation of writes.values())available-=reservation.remaining;`);
lower('    const needed=charge(candidate);',`    const needed=charge(candidate);
    function reserve(){
      const receipt=needed-blocks(candidate.bytes);
      const lease={remaining:needed,written(){lease.remaining=receipt;}};
      writes.set(candidate,lease);
      return lease;
    }`);
lower('if(live)return available>=needed;','if(live)return available>=needed&&reserve();');
lower('for(const key of victims)await discard(key);\n    return true;',
  'for(const key of victims)await discard(key);\n    return reserve();');
lower('planned=extent(snapshot,claim),live=false){',
      'planned=extent(snapshot,claim),live=false,releaseSlot=()=>{}){');
// Equivalent producers join one private serialization. A later durable
// request must still promote a temporary replica, or price its own save
// if capacity or economic admission declined the discretionary one.
lower("    await sdk.run('prism.continuation.retain',async span=>{",`    const key=address({owner:planned.owner,template:planned.template,history:planned.history,
      positions:planned.positions,cuts:planned.cuts});
    while(producers.has(key))await producers.get(key);
    const operation=Promise.resolve().then(()=>serialize());
    producers.set(key,operation);
    try{await operation;}finally{producers.delete(key);}
    async function serialize(){
    await sdk.run('prism.continuation.retain',async span=>{`);
lower('  async function restore(backend,key,positions,record,verification,shared){',
      '  }\n  async function restore(backend,key,positions,record,verification,shared){');
lower('      if(!await place(quote,pinned,live))',`      const reservation=await exclusive(()=>place(quote,pinned,live));
      if(!reservation)`);
lower('        await chmod(payload,0o600);',`        releaseSlot();
        await exclusive(()=>reservation.written());
        await chmod(payload,0o600);`);
lower(`        await rename(payload,file(key,'bin'));
        try{await rename(commit,file(key,'json'));}
        catch(error){await remove(file(key,'bin'));throw error;}
        records.set(key,record);
        if(live)replicas.set(key,claim);`,`        await exclusive(async()=>{
          backend.signal.throwIfAborted();
          // Another producer can settle the same coordinate while this
          // payload is detached. Never replace a pinned backing inode.
          const same=[...records].find(([,r])=>r.owner===owner&&r.template===planned.template&&
            (live||r.history===history)&&r.positions===planned.positions&&
            r.cuts.length===planned.cuts.length&&r.cuts.every((c,i)=>c.key===planned.cuts[i].key));
          if(same){
            if(!live)replicas.delete(same[0]);
            return;
          }
          await rename(payload,file(key,'bin'));
          try{await rename(commit,file(key,'json'));}
          catch(error){await remove(file(key,'bin'));throw error;}
          records.set(key,record);
          if(live)replicas.set(key,claim);
        });`);
lower(`        await remove(commit);
        await remove(payload);`,`        try{await remove(commit);await remove(payload);}
        finally{await exclusive(()=>writes.delete(quote));}`);
lower('return {open,records,discard,borrow,publish,exclusive,release};',
  'return {open,records,discard,borrow,publish,exclusive,release,track,pending,improve};');
// Preserve the selected record across publication of a displaced worker.
lower('    return async backend=>{\n      try{await restore',`    group.proof.catch(()=>{});
    return async (backend,before,signal)=>{
      try{
        await before?.();
        await restore`);
lower(/    let backend,current,prepared,replica;[\s\S]*?(?=    return \{\n      park,)/,`    let backend,current,prepared,replica,detached;
    function prepare(claim){
      if(!primary)return;
      const preceding=detached;
      detached=undefined;
      prepared=pool.track(claim,async()=>{
        await preceding;
        if(current!==claim||backend.signal.aborted)return;
        const snapshot=await slot(backend,true);
        if(current!==claim||backend.signal.aborted)return;
        return {snapshot,plan:extent(snapshot,claim)};
      },async({snapshot,plan},releaseSlot)=>{
        if(replica)await pool.exclusive(()=>pool.release(replica));
        replica=claim;
        if(current===claim&&!backend.signal.aborted)
          await pool.publish(backend,claim,snapshot,undefined,plan,true,releaseSlot);
      });
    }
    async function join(){
      const op=prepared,older=detached;
      prepared=detached=undefined;
      await older;
      return await op?.done;
    }
    async function park(){
      const ready=await join();
      if(!current)return;
      const prior=current;
      const op=pool.track(prior,async()=>{
        await backend.waitIdle();
        if(ready)return ready;
        const snapshot=await slot(backend,true);
        return {snapshot,plan:extent(snapshot,prior)};
      },({snapshot,plan})=>pool.publish(backend,prior,snapshot,undefined,plan));
      await op.done;
      current=undefined;
    }
`);
lower('async begin(body,context=disclose(body,binding)){',
      'async begin(body,context=disclose(body,binding),signal=backend.signal){');
lower('        const ready=await join();\n        const messages=body.messages;', '        const messages=body.messages;');
lower('          current=undefined;\n          if(replica)', '          current=undefined;\n          await join();\n          if(replica)');
lower('        const previous=current;\n        current=undefined;', '        const previous=current;');
lower(/        const restore=await pool.exclusive\(async\(\)=>\{[\s\S]*?if\(restore\)await restore\(backend\);/,`        // The owning lane may continue after the worker has exported the
        // immutable state. The publisher alone owns its pending receipt.
        const own=prepared;
        const offers=[...pool.pending].filter(op=>op!==own&&
          op.claim.owner===claim.owner&&op.claim.template===claim.template&&op.claim.root===claim.root);
        const candidates=()=>[...pool.records].filter(([,record])=>applicable(record));
        let ready;
        if(own&&previous&&extendsClaim(previous)){
          ready=await own.projection;
          await own.released;
          detached=own.done;
          prepared=undefined;
        }else ready=await join();
        current=undefined;
        async function resolve(){
          const known=candidates();
          if(!offers.length&&(!known.length&&(!previous||extendsClaim(previous))||
            ready&&extendsClaim(previous)&&known.every(([,r])=>
              r.cuts.every(c=>ready.plan.cuts.some(l=>l.key===c.key)))))return;
          const live=previous&&(ready?.snapshot??await slot(backend,true));
          if(!offers.length&&!known.length){
            await pool.publish(backend,previous,live);
            return;
          }
          const {prompt}=await call(backend,'/apply-template',body);
          requireState(typeof prompt==='string');
          const {tokens}=await call(backend,'/tokenize',{content:prompt,add_special:true,parse_special:true});
          const coordinate=coordinates(tokens,claim.owner);
          const resident=live&&previous.owner===claim.owner?
            useful(ready?.plan??extent(live,previous),coordinate,tokens.length):0;
          if(offers.length)await pool.improve(offers,applicable,coordinate,tokens.length,resident,signal);
          // Revalidate and pin in one metadata transaction. No worker I/O
          // or template computation may execute under this lock.
          const choice=await pool.exclusive(()=>{
            signal.throwIfAborted();
            let positions=resident,selected;
            for(const [key,record] of candidates()){
              const count=useful(record,coordinate,tokens.length);
              if(count>positions||(selected&&count===positions&&record.bytes<pool.records.get(selected).bytes)){
                positions=count;
                selected=key;
              }
            }
            if(selected)return {selected,restore:pool.borrow(selected,positions)};
          });
          async function preserve(){
            if(!live)return;
            await detached;
            await pool.publish(backend,previous,live,choice?.selected);
          }
          if(choice)await choice.restore(backend,preserve,signal);
          else if(live&&resident<live.tokens.length)await preserve();
        }
        await resolve();`);
lower('record,group.proof,shared);','record,group.proof,shared,signal);');
lower('record,verification,shared){','record,verification,shared,signal){');
lower('const proof=await verification;','const proof=await observe(verification,signal);');
lower('await proof.validate();\n      const {result}', 'await proof.validate();\n      signal.throwIfAborted();\n      const {result}');
// Stopping a provider revokes private continuations even if a producer
// was interrupted. Reload is the sole transfer of ownership across exit.
lower(`        await join();
        if(primary)await pool.exclusive(async()=>{
          for(const key of pool.records.keys())await pool.discard(key);
        });`,`        try{await join();}
        finally{
          if(primary)await pool.exclusive(async()=>{
            for(const key of pool.records.keys())await pool.discard(key);
          });
        }`);
writeFileSync(file,code);
function revise(path,fn){
  code=readFileSync(path,'utf8');
  fn();
  writeFileSync(path,code);
}
revise('src/native/api.mjs',()=>{
  lower('await transfer?.begin(body,context);','await transfer?.begin(body,context,abort);');
  lower('if(bound&&signal.aborted)await backend.transfer?.close(false);',`if(bound&&signal.aborted){
      try{await server.join();}
      finally{await backend.transfer?.close(false);}
    }`);
});
// Capacity readings describe live resources. After the worker has joined,
// the kernel can tear down its mm before JS receives the child exit event.
// Keep the lease until exit but remove its sampler before signalling stop.
revise('src/host/workspace.mjs',()=>{
  lower("if(!leases.has(slot))throw Error('Workspace lease closed');",`if(!leases.has(slot))throw Error('Workspace lease closed');
      if(slot.retired)throw Error('Workspace lease retired');`);
  lower('      close(){leases.delete(slot);}',`      retire(){
        active();
        if(!slot.measure||slot.pending)throw Error('Unsettled worker retirement');
        const {swap}=slot.measure();
        requireBytes(swap);
        // Resident pages remain charged by the OS. The worker can no
        // longer ask for a graph. Preserve the swap liability until exit.
        slot.startup=swap;
        slot.measure=undefined;
        slot.retired=true;
      },
      close(){leases.delete(slot);}`);
});
revise('src/host/llama-server.mjs',()=>lower('      await done.promise;',
  '      await done.promise;\n      if(!child.signal.aborted)entry.retire();'));
