// A caller grants a private, immutable extent namespace. The trusted root
// travels separately from storage. A content address is never an access grant.
import {historyView} from './history.mjs';
import {stateView} from './recurrent-state.mjs';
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
function order(a,width){
  if(!little)for(let i=0;i<a.length;i+=width)a.subarray(i,i+width).reverse();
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
export function continuation(binding,slots,verified,payloads){
  const published=new WeakMap();
  // A lease names one immutable extent namespace for its entire life.
  // Do not carry a restored address into another authority or backing store.
  function index(lease){
    let entry=published.get(lease);
    if(!entry){
      entry={scope:lease.scope,signal:lease.signal,get:lease.get,put:lease.put,
        known:new WeakMap(),roots:new WeakMap()};
      published.set(lease,entry);
    }
    check(entry.scope===lease.scope&&entry.signal===lease.signal&&
      entry.get===lease.get&&entry.put===lease.put);
    return entry;
  }
  function transfer(lease,action,subject,guard,perform){
    const {signal,scope,authorize}=lease;
    const request=Object.freeze({binding,scope,verified,action,subject});
    const stats={readBytes:0,writtenBytes:0,reusedBytes:0,reads:0,writes:0,linked:0,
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
    function get(address,n,target){
      live();
      const start=performance.now();
      const data=lease.get(address,n);
      live();
      check(data instanceof Uint8Array&&(n===undefined||data.length===n));
      // Storage may return borrowed or mutable views. Verify the private
      // snapshot which execution will consume, never an earlier read.
      const own=target?new Uint8Array(target.buffer,target.byteOffset,target.byteLength):new Uint8Array(n??data.byteLength);
      check(own.length===data.length);
      own.set(data);
      const ready=performance.now();
      stats.readMicros+=Math.round((ready-start)*1000);
      check(kappa(own)===address);
      stats.verifyMicros+=Math.round((performance.now()-ready)*1000);
      stats.reads++;stats.readBytes+=own.length;
      return own;
    }
    const entry=index(lease);
    // Nothing enters the live index until all writes, flush, ingress
    // verification and the final grant check have succeeded.
    const pending=new Map();
    const result=perform(put,get,entry,pending,stats);
    permit();
    check(index(lease)===entry);
    for(const [value,ref] of pending){
      entry.known.set(value,ref);
      payloads?.publish(entry,value,ref);
    }

    stats.elapsedMicros=Math.round((performance.now()-begin)*1000);
    return {...result,costs:Object.freeze(stats)};
  }

  function retain(lease,guard,handle,state){
    const receipt=transfer(lease,'retain',handle.key,guard,(put,_,{known,roots},pending,stats)=>{
      const live=roots.get(state);
      if(live){stats.linked++;return live;}
      function save(root){
        // Iterative postorder also handles the unbounded chain of complete
        // index pools. Sorting fields makes object insertion order irrelevant.
        const stack=[root];
        const ref=x=>x===undefined?['absent']:x===null||Number.isSafeInteger(x)?['scalar',x]:pending.get(x)??known.get(x);
        const link=x=>{
          if(x&&typeof x==='object'&&known.has(x))stats.linked++;
          return ref(x);
        };
        while(stack.length){
          const value=stack.at(-1);
          if(ref(value)){stack.pop();continue;}
          check(value&&typeof value==='object');
          const history=historyView(value);
          const view=history??stateView(value);
          if(view instanceof Float32Array||view instanceof Uint32Array||view instanceof Uint16Array){
            const source=new Uint8Array(view.buffer,view.byteOffset,view.byteLength);
            const data=order(history?source:source.slice(),view.BYTES_PER_ELEMENT);
            pending.set(value,[view instanceof Float32Array?'f32':view instanceof Uint16Array?'f16':'u32',put(data),data.length]);
          }else{
            check(Object.getPrototypeOf(value)===Object.prototype);
            const fields=Object.keys(value).sort();
            const child=fields.find(k=>!ref(value[k]));
            if(child!==undefined){stack.push(value[child]);continue;}
            pending.set(value,['record',put(bytes(fields.map(k=>[k,link(value[k])])))]);
          }
          stack.pop();
        }
        return link(root);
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
    index(lease).roots.set(state,{address:receipt.address,equivalent:receipt.equivalent});
    return receipt;
  }

  function restore(lease,guard,address,place,realize,storage){
    const restored=transfer(lease,'restore',address,guard,(_,get,entry,pending,stats)=>{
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
      // Only the authenticated graph may choose resident destinations.
      // Stage bytes into unpublished guest spans and verify those very
      // spans before making the result visible. Equal typed roots share.
      const resident=place?.(edges,capacity);
      if(resident)for(const [id,handle] of resident.targets){
        const target=stateView(handle);
        payload+=target.byteLength;
        if(payload>capacity)throw Error('Insufficient continuation capacity');
        order(get(id,target.byteLength,target),target.BYTES_PER_ELEMENT);
        check(target.every(Number.isFinite));
        pending.set(handle,['f32',id,target.byteLength]);
      }
      function load(root,managed=true){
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
            const array=type==='f16'?Uint16Array:type==='f32'?Float32Array:type==='u32'?Uint32Array:null;
            check(array&&Number.isSafeInteger(n)&&n>=0&&n%array.BYTES_PER_ELEMENT===0);
            payload+=n;
            if(payload>capacity)throw Error('Insufficient continuation capacity');
            // Resolve through the verified store lease after charging the
            // complete logical payload. A resident hit saves transport,
            // never admission, capacity checks or future authorization.
            const target=managed&&storage?.ingress(entry,task.r,array);
            if(target?.resident){
              stats.reusedBytes+=n;
              seen.set(tag,target.value);
              stack.pop();
              continue;
            }
            const data=order(get(id,n,target?.value),array.BYTES_PER_ELEMENT);
            const value=target?.value??new array(data.buffer,data.byteOffset,n/array.BYTES_PER_ELEMENT);
            if(type==='f16')check(value.every(v=>(v&0x7c00)!==0x7c00));
            check(value.every(Number.isFinite));
            seen.set(tag,value);
          }
          pending.set(seen.get(tag),task.r);
          stack.pop();
        }
        return resolve(root);
      }
      const layers=edges.map((row,i)=>{
        check(row.length===slots[i].length);
        const next=new Map(row.map(([slot,r],j)=>{
          check(slot===slots[i][j]);
          const dst=resident?.uses(i,slot)?resident.targets.get(r[1]):undefined;
          const value=dst??load(r,storage?.managed(i,slot)??true);
          if(!realize)return [slot,value];
          const local=realize(i,slot,value);
          if(local!==value)pending.set(local,r);
          return [slot,local];
        }));
        return {key:provenance[i],next,routes:m.routes[i]};
      });
      const request=Object.freeze({action:'consume',binding,scope:m.scope,verified,subject:address});
      const permitted=()=>{
        guard();
        index(lease);
        const ok=!signalExpired(lease)&&lease.authorize(request)===true&&!signalExpired(lease);
        guard();
        return ok;
      };
      const access=()=>{if(!permitted())throw Error('Revoked continuation');};
      return {key,position,layers,output:load(m.output),input,predecessor,parents,equivalent,payload,access,permitted};
    });
    index(lease).roots.set(restored,{address,equivalent:restored.equivalent});
    return restored;
  }
  return {retain,restore};
}
