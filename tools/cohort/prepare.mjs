import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {patchSet} from '../release-contract.mjs';
import parent from '../../prism/activation/result.json' with {type:'json'};
import model from '../../prism/harness-model.json' with {type:'json'};

assert.equal(model.modelKappa,parent.build.modelKappa);
assert.equal(patchSet(),parent.build.patchKappa);
function edit(path,pattern,replacement){
  const s=readFileSync(path,'utf8');
  assert.equal(s.split(pattern).length,2,path);
  writeFileSync(path,s.replace(pattern,()=>replacement));
}

// The numerical producer already decides which recurrent cuts justify
// preservation. Request their physical extent after settlement. A live
// consumer's coordinates are never inferred from message counts alone.
const path='src/native/handoff.mjs';
const lower=(pattern,replacement)=>edit(path,pattern,replacement);
lower('const records=new Map();',`const records=new Map(),readers=new Map(),replicas=new Map();
  const costs={write:0,read:0,written:0,readBytes:0};
  async function release(claim){
    for(const [key,owner] of replicas){
      if(owner!==claim)continue;
      if(readers.has(key))readers.get(key).retire=true;
      else await discard(key);
    }
  }
  // A reader pins the exact receipt through the backend's idle barrier.
  // Only overlapping reads can share a proof. Reopening a file after the
  // last borrow always requires a new integrity check.
  function borrow(key,positions){
    const record=records.get(key);
    requireState(record);
    const shared=readers.has(key);
    if(!shared)readers.set(key,{count:0,proof:digest(file(key,'bin'))});
    const group=readers.get(key);
    ++group.count;
    return async backend=>{
      try{await restore(backend,key,positions,record,group.proof,shared);}
      finally{
        if(!--group.count){
          readers.delete(key);
          if(group.retire)await exclusive(async()=>{
            if(replicas.has(key)&&!readers.has(key))await discard(key);
          });
        }
      }
    };
  }`);
lower('if(key===pinned)continue;', 'if(key===pinned||readers.has(key))continue;');
lower(`async function restore(backend,key,positions){
    const record=records.get(key);`,`async function restore(backend,key,positions,record,verification,shared){`);
lower("const proof=await digest(file(key,'bin'));","const proof=await verification;");
lower("span.placement('restore',positions);","span.placement(shared?'joined-restore':'restore',positions);");
lower('return {open,records,discard,restore,publish,exclusive};','return {open,records,discard,borrow,publish,exclusive,release};');
lower('let backend,current;',`let backend,current,prepared,replica;
    // The projection of a settled numerical state belongs to this
    // generation only. Never let an old completion install a new claim.
    function prepare(claim){
      if(!primary)return;
      prepared=pool.exclusive(async()=>{
        if(current!==claim||backend.signal.aborted)return;
        const snapshot=await slot(backend,true);
        if(current!==claim||backend.signal.aborted)return;
        const plan=extent(snapshot,claim);
        // Terminal state is itself a complete cut, even with no
        // intermediate checkpoint. Release the displaced live replica.
        if(replica)await pool.release(replica);
        replica=claim;
        await pool.publish(backend,claim,snapshot,undefined,plan,true);
        return {snapshot,plan};
      });
      // No detached rejection. The owning lane joins the operation before
      // it can dispatch, erase or retire the numerical state.
      prepared.catch(()=>{});
    }
    async function join(){
      const pending=prepared;
      prepared=undefined;
      return await pending;
    }`);
lower('async function publish(backend,claim,snapshot,pinned){\n    const planned=extent(snapshot,claim);',
      'async function publish(backend,claim,snapshot,pinned,planned=extent(snapshot,claim),live=false){');
lower('records.delete(key);','replicas.delete(key);records.delete(key);');
lower('async function place(candidate,pinned){','async function place(candidate,pinned,live){');
lower('    const victims=[];',`    // A live replica cannot evict established history.
    if(live)return available>=needed;
    const victims=[];`);
lower('const equivalent=[...records.values()].some(r=>','const equivalent=[...records].find(([,r])=>');
lower("if(equivalent){span.placement('resident',planned.positions);return;}",`if(equivalent){
        if(!live)replicas.delete(equivalent[0]);
        span.placement('resident',planned.positions);
        return;
      }
      // Compare measured service time per byte only where known.
      // The first placement measures its own write cost.
      if(live&&costs.written&&costs.readBytes&&planned.evaluationMs<=planned.bytes*
          (costs.write/costs.written+costs.read/costs.readBytes)){
        span.placement('recompute',planned.positions);
        return;
      }
      const started=performance.now();`);
lower('await place(quote,pinned)','await place(quote,pinned,live)');
lower('records.set(key,record);\n        span.continuation',`records.set(key,record);
        if(live)replicas.set(key,claim);
        costs.write+=performance.now()-started;
        costs.written+=record.bytes;
        span.continuation`);
lower('const proof=await verification;',`const started=performance.now();
      const proof=await verification;`);
lower('span.continuation(record.positions,record.bytes,restored);',`costs.read+=performance.now()-started;
      costs.readBytes+=record.bytes;
      span.continuation(record.positions,record.bytes,restored);`);
lower('    async function park(){',`    async function park(){
      const ready=await join();`);
lower('await pool.publish(backend,prior,await slot(backend,true));',
      'await pool.publish(backend,prior,ready?.snapshot??await slot(backend,true),undefined,ready?.plan);');
lower('      invalidate(){current=undefined;},','      async invalidate(){current=undefined;await join();},');
lower('  backend.transfer?.invalidate();','  await backend.transfer?.invalidate();');
lower('        const messages=body.messages;',`        const ready=await join();
        const messages=body.messages;`);
lower('        await pool.exclusive(async()=>{\n          const candidates=',`        const restore=await pool.exclusive(async()=>{
          const candidates=`);
lower('          const live=previous&&await slot(backend,true);',`          // A receipt already covered by the live lane adds no candidate
          // for a strict extension. Leave its exact matching to the worker.
          if(ready&&extendsClaim(previous)&&candidates.every(([,r])=>
            r.cuts.every(c=>ready.plan.cuts.some(l=>l.key===c.key))))return;
          const live=previous&&(ready?.snapshot??await slot(backend,true));`);
lower('useful(extent(live,previous),coordinate,tokens.length)','useful(ready?.plan??extent(live,previous),coordinate,tokens.length)');
lower('          await pool.restore(backend,selected,positions);\n        });',`          return pool.borrow(selected,positions);
        });
        // Independent workers own independent numerical successors. Only
        // reservation and publication use the placement lock.
        if(restore)await restore(backend);`);
lower('return ()=>{current={...claim,evaluationMs:performance.now()-start};};',
      'return ()=>{current={...claim,evaluationMs:performance.now()-start};prepare(current);};');
lower('        current=undefined;\n        if(primary)', '        current=undefined;\n        await join();\n        if(primary)');
// Distinct histories can expose the same cut. Do not duplicate its bytes
// for a temporary replica or transfer the other history's authority.
lower('r.owner===owner&&r.history===history&&',
  'r.owner===owner&&r.template===planned.template&&(live||r.history===history)&&');
// A private payload may not change during a shared read. The content seal
// is verified anew for each borrowing cohort. Check the backing lifetime
// on both sides of each consumer's physical restore as well.
lower("if(!shared)readers.set(key,{count:0,proof:digest(file(key,'bin'))});",`if(!shared){
      const path=file(key,'bin');
      const version=async()=>{
        const {dev,ino,size,mtimeNs,ctimeNs}=await lstat(path,{bigint:true});
        return [dev,ino,size,mtimeNs,ctimeNs].join('/');
      };
      const proof=(async()=>{
        const generation=await version();
        const payload=await digest(path);
        return {...payload,validate:async()=>requireState(await version()===generation)};
      })();
      readers.set(key,{count:0,proof});
    }`);
lower('      const {result}=await slotAction(backend,\'restore\',{filename:key+\'.bin\'});',`      await proof.validate();
      const {result}=await slotAction(backend,'restore',{filename:key+'.bin'});
      await proof.validate();`);
lower('          current=undefined;\n          return;',`          current=undefined;
          if(replica)await pool.exclusive(()=>pool.release(replica));
          replica=undefined;
          return;`);
lower('async invalidate(){current=undefined;await join();}',`async invalidate(){
        current=undefined;
        await join();
        if(replica)await pool.exclusive(()=>pool.release(replica));
        replica=undefined;
      }`);
