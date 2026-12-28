// A caller grants a private, immutable extent namespace. The trusted root
// travels separately from storage. A content address is never an access grant.
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {canonicalJson} from '../../node_modules/prism-code/src/archive.mjs';
import {identity,cheaper} from './intent.mjs';
import {timeline} from './schedule.mjs';

const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const little=new Uint8Array(Uint32Array.of(1).buffer)[0]===1;
const signalExpired=lease=>lease.signal.aborted;
const format='prism.causal-dag.le.v1';
const bytes=x=>encoder.encode(canonicalJson(x));
function check(ok){if(!ok)throw Error('Invalid continuation extent');}
function order(a){
  if(!little)for(let i=0;i<a.length;i+=4)a.subarray(i,i+4).reverse();
  return a;
}

// Compare only alternatives admitted for the same addressed outcome.
// Schedules include the actual dependency edges and resource queues. In
// particular a read overlapping verification is not billed twice.
export function selectRealization(subject,offers){
  let best;
  for(const offer of offers){
    if(offer.subject!==subject||!offer.enabled())continue;
    const {schedule,capacity}=offer;
    if(!Number.isSafeInteger(capacity)||capacity<0||!schedule?.tasks?.length)
      throw Error('Missing realization measurements');
    const costs=timeline({steps:[]},schedule);
    const {micros,peakBytes:bytes}=costs;
    if(bytes<=capacity&&cheaper(best,micros,bytes))best={offer,micros,bytes,costs};
  }
  if(!best)throw Error('No admissible state realization');
  return best;
}

// Only the graph holds object references. The memo is scoped to one live
// store lease, so path-copied KV trees need only publish changed branches.
export function continuation(binding,slots,verified){
  const published=new WeakMap();
  function transfer(lease,action,subject,guard,perform){
    const {signal,scope,authorize}=lease;
    const request=Object.freeze({binding,scope,verified,action,subject});
    const stats={readBytes:0,writtenBytes:0,reusedBytes:0,reads:0,writes:0,
      verifyMicros:0,readMicros:0,writeMicros:0};
    const begin=performance.now();
    function live(){
      guard();
      if(signal.aborted)throw Error('Revoked continuation lease');
    }
    function permit(){
      if(!(signal instanceof AbortSignal)||!scope||typeof scope!=='string'||
        authorize(request)!==true)throw Error('Unauthorized continuation');
      live();
    }
    permit();
    function put(data){
      live();
      const start=performance.now(),address=kappa(data),ready=performance.now();
      stats.verifyMicros+=Math.round((ready-start)*1000);
      const created=lease.put(address,data);
      live();
      check(typeof created==='boolean');
      stats.writeMicros+=Math.round((performance.now()-ready)*1000);
      if(created){stats.writes++;stats.writtenBytes+=data.length;}
      else stats.reusedBytes+=data.length;
      return address;
    }
    function get(address,n){
      live();
      const start=performance.now();
      const data=lease.get(address);
      live();
      check(data instanceof Uint8Array&&(n===undefined||data.length===n));
      // Storage may return borrowed or mutable views. Verify the private
      // snapshot which execution will consume, never an earlier read.
      const own=new Uint8Array(data),ready=performance.now();
      stats.readMicros+=Math.round((ready-start)*1000);
      check(kappa(own)===address);
      stats.verifyMicros+=Math.round((performance.now()-ready)*1000);
      stats.reads++;stats.readBytes+=own.length;
      return own;
    }
    const result=perform(put,get);
    permit();
    stats.elapsedMicros=Math.round((performance.now()-begin)*1000);
    return {...result,costs:Object.freeze(stats)};
  }

  function retain(lease,guard,handle,state){
    return transfer(lease,'retain',handle.key,guard,put=>{
      let known=published.get(lease);
      if(!known)published.set(lease,known=new WeakMap());
      function save(root){
        // Iterative postorder also handles the unbounded chain of complete
        // index pools. Sorting fields makes object insertion order irrelevant.
        const stack=[root];
        const ref=x=>x===undefined?['absent']:x===null||Number.isSafeInteger(x)?['scalar',x]:known.get(x);
        while(stack.length){
          const value=stack.at(-1);
          if(ref(value)){stack.pop();continue;}
          check(value&&typeof value==='object');
          if(value instanceof Float32Array||value instanceof Uint32Array){
            const data=order(new Uint8Array(value.buffer,value.byteOffset,value.byteLength).slice());
            known.set(value,[value instanceof Float32Array?'f32':'u32',put(data),data.length]);
          }else{
            check(Object.getPrototypeOf(value)===Object.prototype);
            const fields=Object.keys(value).sort();
            const child=fields.find(k=>!ref(value[k]));
            if(child!==undefined){stack.push(value[child]);continue;}
            known.set(value,['record',put(bytes(fields.map(k=>[k,ref(value[k])])))]);
          }
          stack.pop();
        }
        return ref(root);
      }
      const {key,position}=handle;
      const edges=state.layers.map(({next})=>Array.from(next,([slot,x])=>[slot,save(x)]));
      const equivalent=identity({binding,position,edges});
      const manifest={format,binding,scope:lease.scope,verified,key,position,edges,equivalent,
        routes:state.layers.map(x=>x.routes),provenance:state.layers.map(x=>x.key),input:state.input,predecessor:state.predecessor,parents:state.parents,
        output:save(state.output)};
      const address=put(bytes(manifest));
      lease.flush?.();
      return {address,equivalent};
    });
  }

  function restore(lease,guard,address){
    return transfer(lease,'restore',address,guard,(_,get)=>{
      const json=id=>JSON.parse(decoder.decode(get(id)));
      const m=json(address);
      check(m.format===format&&m.scope===lease.scope&&m.binding===binding&&m.verified===verified);
      const {key,position,edges,equivalent,provenance,input,predecessor,parents}=m;
      check(position===0?predecessor===null&&parents===null:!!predecessor&&parents?.length===slots.length);
      check(Number.isSafeInteger(position)&&position>=0&&edges.length===slots.length&&
        provenance.length===slots.length&&identity({binding,position,edges})===equivalent);
      check(key===(slots.length===1?provenance[0]:identity({binding,position,predecessor,steps:provenance})));
      const seen=new Map();
      const capacity=lease.capacity;
      let payload=0;
      check(Number.isSafeInteger(capacity)&&capacity>=0);
      function load(root){
        const stack=[{r:root}];
        const resolve=([type,id])=>type==='absent'?undefined:type==='scalar'?id:seen.get(type+id);
        while(stack.length){
          const task=stack.at(-1),[type,id,n]=task.r,tag=type+id;
          if(type==='absent'||type==='scalar'||seen.has(tag)){stack.pop();continue;}
          if(type==='record'){
            if(!task.fields){
              task.fields=json(id);
              for(const [,r] of task.fields)stack.push({r});
              continue;
            }
            seen.set(tag,Object.fromEntries(task.fields.map(([k,r])=>[k,resolve(r)])));
          }else{
            check((type==='f32'||type==='u32')&&Number.isSafeInteger(n)&&n>=0&&n%4===0);
            payload+=n;
            if(payload>capacity)throw Error('Insufficient continuation capacity');
            const data=order(get(id,n));
            const value=type==='f32'?new Float32Array(data.buffer):new Uint32Array(data.buffer);
            check(value.every(Number.isFinite));
            seen.set(tag,value);
          }
          stack.pop();
        }
        return resolve(root);
      }
      const layers=edges.map((row,i)=>{
        check(row.length===slots[i].length);
        const next=new Map(row.map(([slot,r],j)=>{
          check(slot===slots[i][j]);
          return [slot,load(r)];
        }));
        return {key:provenance[i],next,routes:m.routes[i]};
      });
      const access=()=>{
        guard();
        if(signalExpired(lease)||lease.authorize(Object.freeze({action:'consume',binding,
          scope:m.scope,verified,subject:address}))!==true||signalExpired(lease))
          throw Error('Revoked continuation');
        guard();
      };
      return {key,position,layers,output:load(m.output),input,predecessor,parents,equivalent,payload,access};
    });
  }
  return {retain,restore};
}
