// Instantiate the browser's row dependency law over Linux team leases.
// Only scheduling crosses the boundary. Sampling and verification remain
// owned by the individual admitted jobs, including after a handover.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import parent from '../../prism/witness/result.json' with {type:'json'};
import model from '../../prism/harness-model.json' with {type:'json'};
import {patchSet} from '../release-contract.mjs';
assert.equal(model.modelKappa,parent.build.modelKappa);
assert.equal(patchSet(),parent.build.patchKappa);
function lower(path,rules){
  let code=readFileSync(path,'utf8');
  for(const [from,to] of rules){
    assert.equal(code.split(from).length,2,from);
    code=code.replace(from,()=>to);
  }
  writeFileSync(path,code);
}
const law=readFileSync('src/prism/row-access.mjs','utf8');
const [match,read]=law.match(/if\((entry\.job\.units[^)]+)\)group\.readers\.add\(entry\)/);
assert.equal(law.split(match).length,2);
lower('src/prism/grant.mjs',[
  ['return { input, operands, admit:', 'return { input, operands, units, admit:']
]);
lower('src/native/api.mjs',[
  ['  function authorize(job,body,op){',`  function acquire(abort,key,job,body){
    const context=job.operands;
    const row=body.cache_prompt!==false&&context.messages.length&&body.prompt===undefined
      ?{key:context.head.key,job}:undefined;
    return pool.acquire(abort,key,context,row);
  }
  function authorize(job,body,op){`],
  ['release,publishing}=await pool.acquire(abort,undefined,context);',
   'release,publishing,committed}=await acquire(abort,undefined,job,body);'],
  ['lease=await pool.acquire(abort,scoped,context);','lease=await acquire(abort,scoped,job,body);'],
  ["if(receipt.outcome==='ok'&&!abort.aborted)retain?.();","if(receipt.outcome==='ok'&&!abort.aborted){retain?.();committed();}"],
  ["if(receipt.outcome==='ok'&&!abort.aborted)retained?.();","if(receipt.outcome==='ok'&&!abort.aborted){retained?.();lease.committed();}"]
]);
lower('src/native/sequences.mjs',[
  ['export function sequences(primary,extend){',law+`
export function sequences(primary,extend){`],
  ['acquire(signal,key,context){','acquire(signal,key,context,row){'],
  ['const task={signal,key,context,resolve,','const task={signal,key,context,row,resolve,'],
  ['      let lease;',`      // An uncommitted row is a dependency, never a hit. Pass unrelated
      // work through to the remaining provider capacity.
      if(task.row&&[...running].some(s=>s.source===task.row.key))continue;
      let lease;`],
  ['      task.withdraw();\n      const slot={key:task.key,context:task.context,lane:lease?undefined:root};',`      start(task,lease,lease?undefined:root);
    }
  }
  function start(task,lease,state,wave){
      task.withdraw();
      const slot={key:task.key,context:task.context,lane:state};
      // Derive the read effect from the same grant law as the browser.
      if(task.row&&${read.replace('entry.','task.row.')})slot.source=task.row.key;
      function successor(){
        if(!slot.source||!slot.committed||!slot.idle||slot.lane.backend.signal?.aborted||fault.signal.aborted)return;
        // Freeze the disclosed set once. Arrivals after the cut cannot
        // indefinitely extend this physical lease. At most the final
        // consumer can advance recurrent state.
        if(!wave){
          wave=rowAccess();
          for(const pending of waiting){
            if(pending.row?.key===slot.source)wave.add({...pending.row,pending});
          }
        }
        while(wave.order.size){
          const entry=wave.first(slot.source);
          wave.remove(entry);
          const next=entry.pending;
          if(!waiting.has(next)||next.signal.aborted)continue;
          if(next.key!==undefined&&[...running].some(s=>s!==slot&&s.key===next.key))continue;
          return next;
        }
      }`],
  ['          try{\n            await surrender?.();',`          let handed=false;
          try{
            await surrender?.();
            if(!slot.lane?.backend.signal?.aborted)slot.activity?.();
            slot.activity=undefined;
            const next=successor();
            if(next){
              // Keep the physical reservation and live row. Start a new
              // team accounting interval and new cancellation scope.
              start(next,lease,slot.lane,wave);
              handed=true;
              return;
            }`],
  [`            if(lease)await slot.lane?.backend.transfer?.park();
            if(!slot.lane?.backend.signal?.aborted)slot.activity?.();
            slot.activity=undefined;`,`            if(lease)await slot.lane?.backend.transfer?.park();`],
  ['finally{await lease?.close();}','finally{if(!handed)await lease?.close();}'],
  ['if(lease)slot.lane=lane(await lease.ready);','if(!slot.lane)slot.lane=lane(await lease.ready);'],
  ['publishing(){slot.publishing=true;},','committed(){slot.committed=true;},\n          publishing(){slot.publishing=true;},'],
  ["await backend.waitIdle();scope.step('idle');","await backend.waitIdle();scope.step('idle');slot.idle=outcome==='ok';"],
  ['task.reject(error);});\n    }\n  }','task.reject(error);});\n  }']
]);
// A physical read with no new prompt positions and no generated successor
// preserves the complete prepared cut. The old verification remains joined
// by the same owner. Never transfer a claim based on scheduling alone.
lower('src/native/api.mjs',[
  ['    return ()=>{\n      if(consent)', '    return receipt=>{\n      if(consent)'],
  ['      retain?.();','      retain?.(receipt);'],
  ['retain?.();committed();','retain?.(receipt);committed();'],
  ['retained?.();lease.committed();','retained?.(receipt);lease.committed();']
]);
lower('src/native/handoff.mjs',[
  ['        const own=prepared;',`        const own=prepared;
        if(own&&previous&&own.claim===previous&&previous.owner===claim.owner&&
            previous.template===claim.template&&previous.history===claim.history){
          const ready=await own.projection;
          if(ready){
            const {prompt}=await call(backend,'/apply-template',body);
            requireState(typeof prompt==='string');
            const {tokens}=await call(backend,'/tokenize',{content:prompt,add_special:true,parse_special:true});
            const coordinate=coordinates(tokens,claim.owner);
            const {positions,cuts}=ready.plan;
            if(positions===tokens.length&&cuts.at(-1).key===coordinate(positions)){
              await own.released;
              signal.throwIfAborted();
              current=undefined;
              const start=performance.now();
              return receipt=>{
                const usage=receipt?.usage;
                if(receipt?.outcome==='ok'&&usage?.prompt===positions&&usage.prefill===0&&usage.generated===1){
                  current=previous;
                  return;
                }
                // An advancing consumer owns a new successor. Its capture
                // must still join the prior physical publication.
                detached=own.done;
                prepared=undefined;
                current={...claim,evaluationMs:previous.evaluationMs+performance.now()-start};
                prepare(current);
              };
            }
          }
        }`]
]);
