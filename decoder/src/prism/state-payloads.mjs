// Ownership follows the actual persistent value DAG. A new KV path or
// index row stops at an already owned subtree. A view owns its backing
// allocation, even if only part of the allocation is visible.
import {residency} from './residency.mjs';

// A live result has no admissible retirement until its last incoming
// edge disappears. Give the ordinary placement resolver exactly the
// remainder of the grant. An append does not insert all prior keys into
// the placement lock scan. Ordinary claims can still retire priced rows.
export function causalResidency(capacity){
  const base=residency(capacity);
  let pinned=0,peak=0;
  function size(limit,live){
    if(live>limit)throw Error('Insufficient residency for active dependencies');
    base.resize(limit-live);
    capacity=limit;
    pinned=live;
  }
  function measure(){
    peak=Math.max(peak,pinned+base.stats().poolLiveBytes);
  }
  function anchor(bytes){
    check(Number.isSafeInteger(bytes)&&bytes>0);
    size(capacity,pinned+bytes);
    measure();
    let live=true;
    return ()=>{
      check(live);
      size(capacity,pinned-bytes);
      live=false;
    };
  }
  const {map,acquire,makeRoom,touch,unlock,unpin,release,schedule,demand,observe,consume,vacate}=base;
  return {anchor,map,purchase:base.purchase,acquire,makeRoom,touch,unlock,unpin,release,schedule,demand,observe,consume,vacate,
    resize(bytes){size(bytes,pinned);},
    claim(...args){
      const offer=base.claim(...args);
      measure();
      return offer;
    },
    stats(){
      const stats=base.stats();
      return {...stats,poolLiveBytes:stats.poolLiveBytes+pinned,poolPeakBytes:peak,poolCapacityBytes:capacity};
    }};
}

const check=ok=>{if(!ok)throw Error('Invalid causal payload');};
export function statePayloads(pool){
  const live=new Map(),indices=new WeakMap();
  let bytes=0,peak=0,acquired=0,retired=0,linked=0,visited=0,borrowed=0,avoided=0;
  const child=x=>x!==null&&typeof x==='object';
  function acquire(value,roots,grant){
    const todo=[[value,roots]];
    while(todo.length){
      const [x,parents]=todo.pop();
      if(!child(x))continue;
      let node=live.get(x);
      if(node){
        ++node.refs;
        ++linked;
        parents.push(x);
        continue;
      }
      node={refs:1,children:[]};
      if(x instanceof ArrayBuffer){
        const size=x.byteLength;
        check(size>0);
        node.drop=grant??pool.anchor(size);
        grant=undefined;
        bytes+=size;
        acquired+=size;
        peak=Math.max(peak,bytes);
      }else if(ArrayBuffer.isView(x)){
        todo.push([x.buffer,node.children]);
      }else{
        check(Object.getPrototypeOf(x)===Object.prototype);
        for(const v of Object.values(x))if(child(v))todo.push([v,node.children]);
      }
      live.set(x,node);
      parents.push(x);
      ++visited;
    }
  }
  function drop(roots){
    while(roots.length){
      const x=roots.pop(),node=live.get(x);
      if(!node||--node.refs)continue;
      live.delete(x);
      if(node.aliases)for(const [index,key] of node.aliases){
        const set=index.get(key);
        set.delete(x);
        if(!set.size)index.delete(key);
      }
      if(node.drop){
        node.drop();
        bytes-=x.byteLength;
        retired+=x.byteLength;
      }
      for(const v of node.children)roots.push(v);
    }
  }
  // Only a fully verified transfer may add a typed address. Both its
  // namespace and a live physical owner are necessary to borrow it.
  function publish(entry,x,[type,id,n]){
    const node=live.get(x);
    if(!node||!ArrayBuffer.isView(x))return;
    check(x.byteLength===n);
    let index=indices.get(entry);
    if(!index)indices.set(entry,index=new Map());
    const key=type+id;
    if(!index.has(key))index.set(key,new Set());
    if(index.get(key).has(x))return;
    index.get(key).add(x);
    (node.aliases??=[]).push([index,key]);
  }
  function frame(){
    const roots=[];
    let owners=1;
    function hold(value){
      check(owners>0);
      acquire(value,roots);
      return value;
    }
    function ingress(entry,[type,id,n],ArrayType){
      check(owners>0&&Number.isSafeInteger(n)&&n>0&&n%ArrayType.BYTES_PER_ELEMENT===0);
      const known=indices.get(entry)?.get(type+id)?.values().next().value;
      if(known){
        check(known instanceof ArrayType&&known.byteLength===n);
        ++borrowed;
        avoided+=n;
        return {value:hold(known),resident:true};
      }
      const grant=pool.anchor(n);
      let value;
      try{value=new ArrayType(n/ArrayType.BYTES_PER_ELEMENT);}
      catch(err){grant();throw err;}
      acquire(value,roots,grant);
      return {value,resident:false};
    }
    return {hold,ingress,retain(){check(owners>0);owners++;},
      release(){check(owners>0);if(!--owners)drop(roots);}};
  }
  function close(){
    const roots=[];
    for(const [x,node] of live){node.refs=1;roots.push(x);}
    drop(roots);
  }
  return {frame,publish,close,get live(){return bytes;},
    stats:()=>({live:bytes,peak,acquired,retired,linked,visited,borrowed,avoided,nodes:live.size})};
}
