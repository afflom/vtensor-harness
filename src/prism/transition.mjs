// Ordered numerical realization for the decoder conformance trials.
// Program order, operands, index substitution and state outputs come from
// lower(). No branch in the evaluator dispatches on model or tensor name.
import {continuation,selectRealization} from './continuation.mjs';
import {residency} from './residency.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import {identity} from './intent.mjs';
import {arithmetic,canContract} from './decoders.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';

function check(ok,message){if(!ok)throw Error(message);}
const f=Math.fround;
function vector(n,fn,target=new Float32Array(n)){
  for(let i=0;i<n;i++)target[i]=fn(i);
  return target;
}
const map=(x,fn,y)=>vector(x.length,i=>fn(x[i]),y);
const product=xs=>xs.reduce((a,b)=>a*b,1);
const sum=(n,term)=>{
  let s=0;
  for(let i=0;i<n;i++)s=f(s+f(term(i)));
  return s;
};
const sigmoid=x=>f(1/(1+Math.exp(-x)));
const tag=format=>format==='BF16'?-1:format;
const maxWord=Uint32Array.of(-1)[0];
const positive=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>kappa(new Uint8Array(x.buffer,x.byteOffset,x.byteLength));

// One account covers the retained payloads, row scratch and borrowed
// workspaces. Causal state and caller-owned results live outside this heap.
const mapped=new WeakSet(),planners=new WeakMap();
export function contractRows(wasm,capacity) {
  const {memory,row_bytes,project,__heap_base}=wasm;
  const heap=__heap_base.value>>>0;
  const page=1<<16; // WebAssembly page, in bytes.
  const word=Float32Array.BYTES_PER_ELEMENT;
  return rowProvider({memory,heap,addressable:maxWord-heap,contraction:arithmetic,
    grow:extra=>memory.grow(Math.ceil(extra/page)),
    layout(format,width){
      check(width<=maxWord,'Invalid wasm32 matrix');
      return {codec:arithmetic,stride:row_bytes(format,width)>>>0,input:width*word,output:word,
        alignment:word,weightAlignment:1,maxSpan:maxWord>>>1,
        encode:(start,x)=>new Float32Array(memory.buffer,start,width).set(x),
        contract(at,n,start,y,index){
          const result=project(at,format,width,n,start)>>>0;
          y.set(new Float32Array(memory.buffer,result,n),index);
        }};
    }
  },capacity);
}

// Providers supply physical layout, activation encoding and the reduction.
// Rows, selection, residency and leases follow the same causal schedule.
export function rowProvider({memory,heap,addressable,contraction,grow,layout},capacity) {
  check(positive(capacity)&&positive(heap)&&positive(addressable)&&positive(heap+addressable),
    'Missing provider grant');
  check(!mapped.has(memory),'Executable memory already bound');
  capacity=Math.min(capacity,addressable);
  const pool=residency(capacity),entries=new Map(),keys=new WeakMap();
  pool.map(heap,addressable,()=>new Uint8Array(memory.buffer));
  mapped.add(memory);
  function place(size){
    pool.makeRoom(size);
    const ptr=pool.acquire(size);
    const extra=ptr+size-memory.buffer.byteLength;
    try{
      if(extra>0)grow(extra);
      return ptr;
    }catch(error){pool.vacate(ptr);throw error;}
  }
  const descriptor=w=>identity({address:w.address,shape:w.shape,format:w.format,bytes:w.bytes});
  const stats={activations:0,activationHits:0,activationBytesAvoided:0,reads:0,bytes:0,reused:0,avoidedBytes:0,installMicros:0,products:0,inputBytes:0,directBytes:0,stagedBytes:0};
  // Each physical interval belongs to one logical ordinal. A change in
  // grant or transfer geometry never invalidates an already resident row.
  const history=new Map(),intervals=new Map();
  let tick=0,closed=false;
  const clock=()=>tick;
  dot.disclose=(dependencies,start=true)=>{
    if(start)pool.schedule();
    for(const [i,w] of dependencies.entries()){
      const base=coordinate(w.operand)+'/'+w.index;
      const current=entries.get(base);
      if(current)pool.demand(current.offer,i+1);
      for(const part of intervals.get(base)?.values()??[])pool.demand(part.offer,i+1);
    }
  };
  function coordinate(w){
    if(!keys.has(w)){
      check(isLabel(6,w.address),'Missing operand identity');
      if(!Object.isFrozen(w)||!Object.isFrozen(w.shape))return descriptor(w);
      keys.set(w,descriptor(w));
    }
    return keys.get(w);
  }
  function use(w,index,bytes,charge,prepare,span){
    check(!closed,'Closed provider');
    const key=coordinate(w)+'/'+index;
    ++tick;
    const resident=entries.get(key);
    const previous=history.get(key);
    history.set(key,tick);
    if(resident){
      pool.observe(resident.offer,previous,clock);
      pool.touch(resident.offer);
      ++stats.reused;
      stats.avoidedBytes+=bytes;
      return resident;
    }
    const item={};
    const drop=()=>{
      if(item.handle!==undefined)pool.vacate(item.handle);
      entries.delete(key);
      if(span){
        const group=intervals.get(span.base);
        group?.delete(span.start);
        if(!group?.size)intervals.delete(span.base);
      }
    };
    if(index!=='constant')item.handle=place(charge);
    try{
      item.offer=pool.claim(charge,()=>({restore:item.micros,write:0}),drop,item.handle,true);
      if(previous!==undefined)pool.observe(item.offer,previous,clock);
      const start=performance.now();
      prepare(item);
      item.micros=Math.ceil((performance.now()-start)*1000);
      stats.installMicros+=item.micros;
      stats.bytes+=bytes;
      ++stats.reads;
      entries.set(key,item);
      if(span){
        if(!intervals.has(span.base))intervals.set(span.base,new Map());
        item.start=span.start;
        item.end=span.end;
        intervals.get(span.base).set(span.start,item);
      }
      return item;
    } catch(e){
      drop();
      if(item.offer){pool.unpin(item.offer);pool.release(item.offer);}
      throw e;
    }
  }
  function* schedule(base,rows,batch){
    if(entries.has(base)){yield [0,rows];return;}
    const parts=[...intervals.get(base)?.values()??[]].sort((a,b)=>a.start-b.start);
    for(const {start,end} of parts)yield [start,end];
    let cursor=0;
    for(const {start,end} of parts){
      for(let i=cursor;i<start;i+=batch)yield [i,Math.min(i+batch,start)];
      cursor=end;
    }
    for(let i=cursor;i<rows;i+=batch)yield [i,Math.min(i+batch,rows)];
  }
  // The graph discloses each broadcast activation and its subsequent
  // consumers once, when binding this provider. The codec comes from the
  // executable. Weight location, expert and output width are irrelevant.
  const admitted=new WeakSet();
  planners.set(dot,requests=>{
    const bySource=new Map(),plan=new Map();
    for(const {i,source,w} of requests){
      const width=w.shape[0];
      const {input,alignment,codec}=layout(tag(w.format),width);
      check(codec!==undefined,'Undeclared activation codec');
      const key=JSON.stringify([source,codec,width,input,alignment]);
      const prior=bySource.get(key);
      const use={i,group:prior?.group??{}};
      if(prior){
        admitted.add(prior);admitted.add(use);
        prior.next=i-prior.i;
        plan.set(prior.i,prior);
        plan.set(i,use);
      }
      bySource.set(key,use);
    }
    return plan;
  });
  const saved=new Map();
  function drop(cell){
    pool.unpin(cell.offer);
    cell.offer.retire();
    pool.release(cell.offer);
  }
  function dot(w,x,ids,y,demand){
    const [width,rows=1,units]=w.shape;
    const format=tag(w.format);
    check(w.shape.length<=3&&[width,rows].every(positive),'Invalid encoded matrix');
    check((units===undefined)===(ids==null),'Missing or spurious selection');
    const {stride,input,output,alignment,weightAlignment,maxSpan,encode,contract}=layout(format,width);
    check([stride,input,alignment,weightAlignment,maxSpan].every(positive)&&
      Number.isSafeInteger(output)&&output>=0,'Invalid matrix layout');
    const bytes=stride*rows;
    check(positive(bytes)&&positive(w.bytes)&&bytes===w.bytes/(units??1),'Invalid encoded matrix span');
    const count=ids?.length??1;
    check(positive(count) && (!ids||new Set(ids).size===count&&
      ids.every(i=>Number.isSafeInteger(i)&&i>=0&&i<units)),'Invalid selected rows');
    check(x.length===width||x.length===width*count,'Invalid dot input');
    check(!closed,'Closed provider');
    // Respect the kernel's span limit and both alignment obligations.
    // Workspaces and borrowed constants remain pinned for this operation.
    let room=capacity;
    for(const cell of active.values())room-=cell.offer.bytes;
    for(const offer of borrowed)room-=offer.bytes;
    const overhead=input+alignment-1,pad=weightAlignment-1;
    const extent=w.extent??bytes;
    check(positive(extent),'Invalid provider extent');
    const batch=Math.min(rows,Math.floor((room-overhead-pad)/(stride+output)),
      Math.floor(maxSpan/stride),
      Math.max(1,Math.floor(extent/stride)));
    check(batch>0,'Insufficient residency for an encoded row');
    y??=new Float32Array(count*rows);
    const scratch=overhead+batch*output;
    if(demand!==undefined)check(admitted.has(demand)&&x.length===width,'Invalid activation lease');
    const group=demand?.group;
    let cell=saved.get(group);
    if(cell&&cell.bytes!==scratch){
      // The ordered guest writes rows immediately after the activation.
      // Its output reservation must still be valid for this consumer.
      drop(cell);
      cell=undefined;
    }
    const hit=!!cell;
    if(hit){
      pool.touch(cell.offer);
      pool.consume(cell.offer);
      ++stats.activationHits;
      stats.activationBytesAvoided+=input;
    }else{
      const ptr=place(scratch);
      cell={bytes:scratch,micros:0,start:Math.ceil(ptr/alignment)*alignment};
      try{
        cell.offer=pool.claim(scratch,()=>({write:0,restore:cell.micros}),()=>{
          saved.delete(group);
          pool.vacate(ptr);
        },ptr);
      }catch(error){pool.vacate(ptr);throw error;}
    }
    const {start}=cell;
    let complete=false;
    try{
      for(let s=0;s<count;s++){
        const ordinal=ids?.[s]??0;
        const base=coordinate(w)+'/'+ordinal;
        // Row outputs are independent. Consume present intervals before
        // any miss can retire them. Position and inner-product order stay fixed.
        if(!hit&&(!s||x.length!==width)){
          const begin=demand?performance.now():0;
          encode(start,x.subarray(s*width,(s+1)*width));
          if(demand)cell.micros=Math.ceil((performance.now()-begin)*1000);
          ++stats.activations;
          stats.inputBytes+=width*x.BYTES_PER_ELEMENT;
        }
        for(const [first,end] of schedule(base,rows,batch)){
          const length=end-first,size=length*stride;
          const span=length===rows?undefined:{base,start:first,end};
          const key=span?ordinal+'/'+first+'-'+end:ordinal;
          const item=use(w,key,size,size+pad,entry=>{
            entry.at=Math.ceil(entry.handle/weightAlignment)*weightAlignment;
            const dst=new Uint8Array(memory.buffer,entry.at,size);
            const block=w.read(ordinal*bytes+first*stride,size,dst);
            check(block instanceof Uint8Array&&block.byteLength===size,'Short weight read');
            if(block.buffer===dst.buffer&&block.byteOffset===dst.byteOffset)stats.directBytes+=size;
            else{dst.set(block);stats.stagedBytes+=size;}
          },span);
          try{
            // A surviving extent may be larger than today's output grant.
            for(let i=0;i<length;i+=batch){
              const n=Math.min(length-i,batch);
              contract(item.at+i*stride,n,start,y,s*rows+first+i);
            }
          }finally{pool.unpin(item.offer);}
        }
        ++stats.products;
      }
      complete=true;
    }finally{
      if(complete&&demand?.next){
        saved.set(group,cell);
        pool.unpin(cell.offer);
        pool.demand(cell.offer,demand.next);
      }else drop(cell);
    }
    return y;
  }
  // Only dead, non-escaping intermediates enter the workspace. Alias
  // intervals are extended through views by the lowering below.
  const idle=new Map(),active=new Map();
  dot.take=n=>{
    const ready=idle.get(n);
    let cell=ready?.values().next().value;
    if(cell){
      ready.delete(cell);
      pool.touch(cell.offer);
    }else{
      const start=performance.now();
      cell={};
      cell.offer=pool.claim(n*Float32Array.BYTES_PER_ELEMENT,
        ()=>({write:0,restore:cell.cost,next:cell.distance}),()=>{
          const set=idle.get(n);
          set?.delete(cell);
          if(!set?.size)idle.delete(n);
        });
      cell.data=new Float32Array(n);
      cell.cost=Math.ceil((performance.now()-start)*1000);
    }
    if(cell.previous!==undefined)cell.distance=Math.max(1,tick-cell.previous);
    cell.previous=tick;
    active.set(cell.data,cell);
    return cell.data;
  };
  dot.give=data=>{
    const cell=active.get(data);
    if(!cell)return;
    active.delete(data);
    pool.unpin(cell.offer);
    if(!idle.has(data.length))idle.set(data.length,new Set());
    idle.get(data.length).add(cell);
  };
  const borrowed=new Set();
  dot.join=()=>{for(const offer of borrowed)pool.unpin(offer);borrowed.clear();};
  dot.end=()=>{
    dot.join();
    for(const cell of saved.values())drop(cell);
    for(const data of active.keys())dot.give(data);
  };
  dot.constant=w=>{
    const item=use(w,'constant',w.bytes,product(w.shape)*Float32Array.BYTES_PER_ELEMENT,
      entry=>{entry.value=parameter(w);});
    borrowed.add(item.offer);
    return item.value;
  };
  dot.contraction=contraction;
  dot.stats=()=>({...stats,...pool.stats(),linearBytes:memory.buffer.byteLength});
  dot.resize=bytes=>{const limit=Math.min(bytes,addressable);pool.resize(limit);capacity=limit;};
  dot.close=()=>{
    closed=true;
    dot.end();
    for(const item of entries.values()){item.offer.retire();pool.release(item.offer);}
    for(const cells of idle.values())for(const cell of cells)pool.release(cell.offer);
    idle.clear();history.clear();
    pool.resize(0);
    mapped.delete(memory);
  };
  return Object.freeze(dot);
}

// GGML IQ4_NL's signed alphabet and Q1_0 block layout are codec data.
const iq4=Int8Array.of(-127,-104,-83,-65,-49,-35,-22,-10,1,13,25,38,53,69,89,113);
const tableCodecs=new Map([[20,{width:32,bits:4}],[41,{width:128,bits:1}]]);
function half(view,offset){
  const bits=view.getUint16(offset,true),exponent=bits>>10&31,mantissa=bits&1023;
  check(exponent!==31,'Nonfinite coefficient');
  return (bits>>15?-1:1)*(exponent?1024+mantissa:mantissa)*2**((exponent||1)-25);
}
function parameterBytes(format,n){
  if(format===0)return Float32Array.BYTES_PER_ELEMENT*n;
  if(format===1||format==='BF16'||format===30)return Uint16Array.BYTES_PER_ELEMENT*n;
  const codec=tableCodecs.get(format);
  check(codec&&n%codec.width===0,'Unsupported parameter encoding');
  return n/codec.width*(Uint16Array.BYTES_PER_ELEMENT+codec.width*codec.bits/8);
}
function rotate(x,position,width,d,theta,target){
  if(!theta)return map(x,v=>v,target);
  check(d%2===0&&d<=width&&x.length%width===0,'Incomplete rotary pair');
  const y=target??new Float32Array(x.length);
  if(d<width)y.set(x);
  for(let j=0;j<d/2;j++){
    const angle=f(position*f(theta**(-2*j/d)));
    const c=f(Math.cos(angle)),s=f(Math.sin(angle));
    for(let i=j;i<x.length;i+=width){
      y[i]=f(x[i]*c)-f(x[i+d/2]*s);
      y[i+d/2]=f(x[i]*s)+f(x[i+d/2]*c);
    }
  }
  return y;
}
function parameter(w){
  const n=product(w.shape),raw=w.read(0,w.bytes);
  check(raw.byteLength===parameterBytes(w.format,n),'Short parameter');
  const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
  if(w.format===1)return vector(n,i=>half(view,i*2));
  const codec=tableCodecs.get(w.format);
  if(codec){
    const {width,bits}=codec,stride=parameterBytes(w.format,width);
    return vector(n,i=>{
      const start=Math.floor(i/width)*stride,scale=half(view,start),j=i%width;
      const byte=raw[start+2+(bits===1?j>>3:j%(width/2))];
      return scale*(bits===1?((byte>>(j%8))&1?1:-1):iq4[j<width/2?byte&15:byte>>4]);
    });
  }
  if(w.format===0 && raw.length===4*n)return vector(n,i=>view.getFloat32(i*4,true));
  check((w.format==='BF16'||w.format===30)&&raw.length===2*n,'Invalid scale representation');
  const bits=Uint32Array.from({length:n},(_,i)=>view.getUint16(i*2,true)<<16);
  return new Float32Array(bits.buffer);
}

// Each operand axis is either free, bound, or absent (broadcast). Compile
// one stride map per incidence. No implicit truncation or cyclic broadcast.
function strides(from,to,size){
  let pitch=1;
  const map=from.map(a=>{
    const i=to.indexOf(a);
    check(i>=0,'Unbound operand axis');
    const stride=pitch;
    pitch*=size(a);
    return [stride,size(a),product(to.slice(0,i).map(size))];
  });
  return i=>{
    let offset=0;
    for(const [stride,n,div] of map)offset+=stride*(Math.floor(i/div)%n);
    return offset;
  };
}

const primitives={
  repeat:({inputs:[x],length})=>{
    check(length%x.length===0,'Inconsistent repetition');
    return vector(length,i=>x[i%x.length]);
  },
  deinterleave:({inputs:[x],shape:[width],attrs:{part,parts},length})=>{
    check(x.length===parts*length&&part>=0&&part<parts,'Inconsistent paired heads');
    return vector(length,i=>x[(Math.floor(i/width)*parts+part)*width+i%width]);
  },
  tokenHistory:({inputs:[token],config:{ngram,eos},prior})=>{
    const history=new Uint32Array(ngram);
    history.fill(eos);
    history[0]=token[0];
    if(prior&&prior[0]!==eos)history.set(prior.subarray(0,ngram-1),1);
    return history;
  },
  ngrams:({inputs:[history],config:{multipliers,offsets,buckets,perOrder},length})=>{
    const ids=new Uint32Array(length);
    let mixed=0n,i=0;
    for(const [j,t] of history.entries()){
      mixed^=BigInt.asUintN(64,BigInt(t)*BigInt(multipliers[j]));
      if(j)for(let k=0;k<perOrder;k++){
        const ordinal=Number(mixed%BigInt(buckets[i]))+offsets[i];
        check(Number.isSafeInteger(ordinal)&&ordinal<=maxWord,'Invalid table ordinal');
        ids[i++]=ordinal;
      }
    }
    check(i===ids.length,'Invalid n-gram structure');
    return ids;
  },
  signedRootGate:({inputs:[scores],config,attrs})=>{
    const scale=f(1/Math.sqrt(config[attrs.width]));
    return map(scores,v=>{
      const s=f(v*scale);
      return sigmoid(Math.sign(s)*f(Math.sqrt(Math.max(Math.abs(s),f(attrs.minimum)))));
    });
  },
  poolKeys:({inputs:[x,w],prior,position,config})=>{
    const {pool,idx}=config;
    const count=(prior?.count??0)+1;
    const partial=vector(idx,i=>x[i]+(prior?.partial?.[i]??0));
    const previous=prior?.done??null;
    if(count<pool)return {count,partial,done:previous};
    const scale=f(1/pool);
    const normalized=normalize({inputs:[map(partial,v=>v*scale),w],attrs:{epsilon:'epsilon'},
      config,shape:[idx]},false);
    const row=rotate(normalized,position+1-pool,idx,config.rotary,config.theta);
    return {count:0,done:{row,previous,ordinal:(previous?.ordinal??-1)+1}};
  },
  selectPools:({inputs:[q,pools],config:{pool,top,idx,idxHeads},length,position})=>{
    // Completed groups and the exact unfinished tail are visible. Until
    // the logical domain exceeds top, ranking cannot change the mask.
    if(length===position+1)return Uint32Array.from({length},(_,i)=>i);
    const scores=[],scale=f(1/Math.sqrt(idx));
    for(let node=pools.done;node;node=node.previous){
      const score=sum(idxHeads,h=>scale*Math.max(0,sum(idx,j=>q[h*idx+j]*node.row[j])));
      scores.push({score,ordinal:node.ordinal});
    }
    const winners=scores.sort((a,b)=>b.score-a.score||a.ordinal-b.ordinal)
      .slice(0,top/pool).map(x=>x.ordinal).sort((a,b)=>a-b);
    return Uint32Array.from({length},(_,i)=>i<top?
      winners[Math.floor(i/pool)]*pool+i%pool:position+1-length+i);
  },
  lookup:({inputs:[w],selection,dot,length})=>{
    const [width,rows]=w.shape,bytes=w.bytes/rows;
    check(positive(bytes)&&selection?.length*width===length,'Invalid table');
    const y=new Float32Array(length);
    for(const [j,index] of selection.entries()){
      check(index<rows,'Invalid token');
      const start=index*bytes;
      const view={address:identity({table:w.address,index}),shape:[width],format:w.format,bytes,
        read:(offset,n)=>w.read(start+offset,n)};
      y.set(dot.constant(view),j*width);
    }
    return y;
  },
  argmax:({inputs:[x]})=>{
    let best=0;
    for(let i=1;i<x.length;i++)if(x[i]>x[best])best=i;
    return Uint32Array.of(best);
  },
  divide:({inputs:[x],attrs,config})=>map(x,v=>v/f(config[attrs.by])),
  tanh:({inputs:[x]})=>map(x,Math.tanh),
  dot:({dot,inputs:[w,x],selection,target,demand})=>dot(w,x,selection,target,demand),
  add:c=>pointwise(c,(a,b)=>a+b),
  mul:c=>pointwise(c,(a,b)=>a*b),
  sigmoid:({inputs:[x],target})=>map(x,sigmoid,target),
  double:({inputs:[x],target})=>map(x,v=>v+v,target),
  softplus:({inputs:[x],target})=>map(x,v=>Math.max(v,0)+Math.log1p(Math.exp(-Math.abs(v))),target),
  scale:({inputs:[x],attrs,config,target})=>map(x,v=>v*f(config[attrs.by]),target),
  view:({inputs:[x]})=>x,
  slice:({inputs:[x],attrs,config,length})=>{
    const start=attrs.after.reduce((n,a)=>n+config[a],0);
    check(Number.isSafeInteger(start)&&start>=0&&start+length<=x.length,'Invalid split');
    return x.subarray(start,start+length);
  },
  rms:c=>normalize(c,false),
  l2:c=>normalize(c,true),
  sum:c=>reduce(c,false),
  reduceWeighted:c=>reduce(c,true),
  softmax:({inputs:[x],shape:[width],target})=>{
    const y=target??new Float32Array(x.length);
    for(let offset=0;offset<x.length;offset+=width){
      let high=-Infinity;
      for(let j=0;j<width;j++)high=Math.max(high,x[offset+j]);
      const total=sum(width,j=>y[offset+j]=f(Math.exp(f(x[offset+j]-high))));
      for(let j=0;j<width;j++)y[offset+j]/=total;
    }
    return y;
  },
  top:({inputs:[x],length})=>{
    check(length<=x.length,'Selection exceeds domain');
    return Uint32Array.from(x.keys()).sort((a,b)=>x[b]-x[a]||a-b).slice(0,length);
  },
  renormalize:({inputs:[x,ids]})=>{
    const total=sum(ids.length,i=>x[ids[i]]);
    return vector(ids.length,i=>x[ids[i]]/total);
  },
  rotary:({inputs:[x],position,config,attrs,target})=>rotate(x,position,
    config[attrs.width??'d'],config[attrs.dimensions??'d'],config.theta,target),
  // Store each KV row only once. Grouped heads borrow views of that row.
  append:({inputs:[key,value],prior,position,config:{window,visible}})=>{
    // Path-copy only the changed slot. A previous branch still sees its
    // original tree. The domain grows as needed, with no reserved rows.
    const index=window?position%window:position;
    let span=prior?.span??1,tree=prior?.tree;
    while(index>=span){tree={left:tree};span*=2;}
    function put(node,n,i){
      if(n===1)return {key,value,position};
      const half=n/2;
      return i<half?{left:put(node?.left,half,i),right:node?.right}:
        {left:node?.left,right:put(node?.right,half,i-half)};
    }
    return {key,value,position,span,tree:put(tree,span,index)};
  },
  keys:c=>visible(c,'key'),
  values:c=>visible(c,'value'),
  scaledDot:({inputs:[q,k],config:{d},length})=>{
    const scale=f(1/Math.sqrt(d));
    return vector(length,i=>{
      const head=Math.floor(i/k.count),key=k.at(i%k.count,head);
      return sum(d,j=>q[head*d+j]*key[j])*scale;
    });
  },
  conv:({inputs:[x,w],prior,config,attrs})=>{
    const {kernel,channels}=config,stride=attrs.stride?config[attrs.stride]:1;
    check(prior.length===(kernel-1)*channels*stride,'Invalid convolution history');
    return vector(channels,i=>sum(kernel,j=>(j===kernel-1?x[i]:prior[j*stride*channels+i])*w[i*kernel+j]));
  },
  shift:({inputs:[x],prior})=>{
    const y=new Float32Array(prior.length);
    if(y.length){y.set(prior.subarray(x.length));y.set(x,y.length-x.length);}
    return y;
  },
  delta:({inputs:[k,v,g,b],prior,config:{heads,groups,d}})=>{
    const y=new Float32Array(prior.length);
    for(let h=0;h<heads;h++){
      const decay=f(Math.exp(g[h])),base=(h%groups)*d;
      for(let i=h*d;i<(h+1)*d;i++){
        const offset=i*d;
        for(let j=0;j<d;j++)y[offset+j]=prior[offset+j]*decay;
        const error=f(v[i]-sum(d,j=>k[base+j]*y[offset+j]));
        const correction=f(b[h]*error);
        for(let j=0;j<d;j++)y[offset+j]+=f(k[base+j]*correction);
      }
    }
    return y;
  },
  readout:({inputs:[state,q],config:{groups,d},length})=>{
    const scale=f(1/Math.sqrt(d));
    return vector(length,i=>{
      const base=(Math.floor(i/d)%groups)*d;
      return sum(d,j=>state[i*d+j]*q[base+j])*scale;
    });
  },
};
function normalize({inputs:[x,w],attrs,config,shape:[n],target},l2){
  const y=target??new Float32Array(x.length);
  const eps=config[attrs.epsilon];
  check(eps>0&&(!w||w.length===n),'Invalid normalization');
  for(let offset=0;offset<x.length;offset+=n){
    const square=sum(n,i=>x[offset+i]*x[offset+i]);
    const scale=f(1/Math.sqrt(f((l2?square:f(square/n))+eps)));
    for(let i=0;i<n;i++){
      const factor=w?f(w[i]+Number(!!attrs.centered)):1;
      y[offset+i]=f(x[offset+i]*scale)*factor;
    }
  }
  return y;
}
function visible({inputs:[state,ids],config:{groups,heads,d,visible,window}},which){
  return {count:visible,at(i,head){
    const pos=ids?ids[i]:state.position+1-visible+i;
    let j=window?pos%window:pos,row=state.tree;
    for(let n=state.span/2;n>=1;n/=2){
      if(j<n)row=row.left;
      else {row=row.right;j-=n;}
    }
    check(row.position===pos&&row[which].length===d*groups,'Missing visible state');
    const start=Math.floor(head*groups/heads)*d;
    return row[which].subarray(start,start+d);
  }};
}
function pointwise({inputs,indices,length,target},combine){
  return vector(length,i=>combine(inputs[0][indices[0](i)],inputs[1][indices[1](i)]),target);
}
function reduce({length,inputs,indices,op,size,target},weighted){
  const n=product(op.reduction.map(size));
  if(!ArrayBuffer.isView(inputs[0])){
    const d=size(op.axes[0]),result=target?.fill(0)??new Float32Array(length);
    for(let h=0;h<length/d;h++)for(let j=0;j<n;j++){
      const row=inputs[0].at(j,h),coefficient=inputs[1][indices[1](h*d+j*length)];
      for(let i=0;i<d;i++)result[h*d+i]+=f(row[i]*coefficient);
    }
    return result;
  }
  return vector(length,i=>sum(n,j=>{
    const k=i+j*length,a=inputs[0][indices[0](k)];
    return weighted?a*inputs[1][indices[1](k)]:a;
  }),target);
}

export function bindTransition(description,parameters,operands){
  const {program,axes,labels}=description;
  const names=program.axisOrder.map(i=>axes[i]);
  const config=Object.freeze(Object.fromEntries(Object.entries(parameters).map(([k,v])=>
    [k,Array.isArray(v)?Object.freeze([...v]):v])));
  check(config.initial.length===program.inputs.length&&
    config.initial.every(n=>n===null||Number.isSafeInteger(n)&&n>=0),'Invalid state dimensions');
  check(config.window==null||positive(config.window),'Invalid visibility window');
  check(operands.size===program.ports.length,'Incomplete physical binding');
  const family=program.family();
  const resources=new Map();
  const dims=new Map(program.inputs.map(a=>[a.key,a.axes]));
  for(const p of program.ports){
    const w=operands.get(p.role);
    check(w&&w.shape.every((n,i)=>n===config[names[p.axes[i]]]),'Inconsistent parameter '+p.role);
    check(positive(w.bytes),'Unbound parameter extent');
    family.bind(p.index,w.shape,w.format,{address:w.address,extents:w.shape,offset:w.shape.map(()=>0)});
    resources.set(p.key,Object.freeze({...w,shape:Object.freeze([...w.shape])}));
    dims.set(p.key,p.axes);
  }
  const plan=family.resolve();
  const binding=identity({definition:program.definition,parameters:config,
    weights:family.finish().map(w=>[w.physical.address,w.shape,w.format])});
  const executable=plan.map(({op,dependencies,selection,state},i)=>{
    const {primitive,attrs,arithmetic:profile}=JSON.parse(op.meaning);
    const expected=primitive==='dot'?description.contraction:arithmetic;
    check((profile===arithmetic||isLabel(6,profile))&&profile===expected&&
      Object.hasOwn(primitives,primitive),'Unavailable arithmetic');
    const sources=op.sources.map(key=>dims.get(key));
    if(primitive==='dot'){
      const w=resources.get(dependencies[0].port);
      check(w&&canContract(w.format),'Unsupported contraction encoding');
    }
    for(const ref of dependencies)if(ref.port!==undefined&&primitive!=='dot'){
      const w=resources.get(ref.port);
      check(w.bytes===parameterBytes(w.format,product(w.shape)),'Unsupported parameter encoding');
    }
    dims.set(op.key,op.axes);
    return {op,primitive,attrs,sources,dependencies,selection,state,label:labels[i]};
  });
  const side=program.inputs.slice(1).filter(p=>p.kind==='index');
  check(program.inputs.length===program.successors.length+side.length+1,'Incomplete transition');
  const external=side.map(p=>({type:p.type,shape:p.axes.map(i=>config[names[i]])}));
  if(config.heads!==undefined)check(positive(config.groups)&&positive(config.heads)&&
    config.heads%config.groups===0,'Inconsistent head grouping');
  const requirements=family.requirements();
  const eligible=(providers,verify)=>family.eligible(providers,verify);
  const dynamic=i=>names[i]==='visible';
  const inputShape=program.inputs[0].axes.map(i=>config[names[i]]);
  const outputShape=program.plan.at(-1).axes.map(i=>config[names[i]]);
  check([...inputShape,...outputShape].every(positive),'Invalid interface axes');
  const owners=[],until=[],escape=new Set(),releases=executable.map(()=>[]);
  for(const [i,e] of executable.entries()){
    const {primitive,dependencies,op}=e;
    const alias=primitive==='slice'||primitive==='view';
    const owner=alias?owners[dependencies[0].step]:i;
    owners.push(owner);
    until[i]=i;
    for(const d of op.deps){
      until[owners[d]]=i;
      if(op.kind==='state'&&primitive==='append')escape.add(owners[d]);
    }
    if(op.kind!=='number'||alias)escape.add(i);
    e.dynamic=[...op.axes,...op.reduction,...e.sources.flat()].some(dynamic);
  }
  escape.add(owners.at(-1));
  for(const [i,end] of until.entries())if(!escape.has(i))releases[end].push(i);
  // Fuse an immediately consumed sigmoid into its product only when both
  // operands have the same axes and the rounded sigmoid has no other use.
  for(const [i,e] of executable.entries()){
    const source=executable[i-1];
    if(e.primitive!=='mul'||source?.primitive!=='sigmoid'||until[i-1]!==i||
       escape.has(i-1)||e.dependencies.filter(d=>d.step===i-1).length!==1)continue;
    if(!e.sources.every(s=>s.length===e.op.axes.length&&s.every((v,j)=>v===e.op.axes[j])))continue;
    e.fused=i-1;
  }
  function geometry(e,size){
    const {op,primitive,sources}=e;
    const shape=op.axes.map(size),length=product(shape);
    const indices=['add','mul','sum','reduceWeighted'].includes(primitive)?
      sources.map(from=>strides(from,[...op.axes,...op.reduction],size)):null;
    return {shape,length,indices};
  }
  for(const e of executable)if(!e.dynamic)e.geometry=geometry(e,i=>config[names[i]]);
  // One ordinal records each selection, irrespective of how many siblings
  // consume it. Input and successor addresses propagate through composition.
  const selections=new Set(executable.flatMap(e=>e.selection?.step===undefined?[]:[e.selection.step]));
  const routed=new Map();
  for(const e of executable)if(e.selection?.step!==undefined){
    if(!routed.has(e.selection.step))routed.set(e.selection.step,[]);
    routed.get(e.selection.step).push(resources.get(e.dependencies[0].port));
  }
  const broadcasts=executable.flatMap(({op,primitive,sources,dependencies},i)=>{
    if(primitive!=='dot')return [];
    const w=resources.get(dependencies[0].port);
    if(product(sources[1].map(j=>config[names[j]]))!==w.shape[0])return [];
    return [{i,source:op.sources[1],w}];
  });
  function evaluate(dot,x,last,position,activation,observe,origin,sharing){
    const count=position+1;
    const visible=config.pool?Math.min(count-count%config.pool,config.top)+count%config.pool:
      config.window?Math.min(count,config.window):count;
    const env={...config,visible};
    const size=i=>{const n=env[names[i]];check(positive(n),'Unbound axis');return n;};
    const args=program.inputs.map((a,i)=>{
      if(!i)return x;
      if(a.kind==='index')return origin;
      if(last)return last.next.get(i);
      const init=config.initial[i];
      return init===null?null:new Float32Array(init);
    });
    const values=[],routes=[];
    const resolve=ref=>{
      if(ref.step!==undefined)return values[ref.step];
      if(ref.input!==undefined)return args[ref.input];
      return dot.constant(resources.get(ref.port));
    };
    for(const [i,e] of executable.entries()){
      const {op,primitive,attrs,dependencies,selection,state,label}=e;
      const {shape,length,indices}=e.geometry??geometry(e,size);
      const inputs=dependencies.map((r,j)=>j===0&&['dot','lookup'].includes(primitive)?
        resources.get(r.port):resolve(r));
      if(executable[i+1]?.fused===i){
        values.push(inputs[0]);
        continue;
      }
      const target=!escape.has(i)&&workspace.has(primitive)?dot.take(length):undefined;
      let result;
      if(e.fused!==undefined){
        const source=executable[e.fused],which=dependencies.findIndex(d=>d.step===e.fused);
        const trace=observe?new Float32Array(length):undefined;
        result=vector(length,j=>{
          const s=sigmoid(inputs[which][j]);
          if(trace)trace[j]=s;
          return s*inputs[1-which][j];
        },target);
        observe?.(source.label,trace);
      }else result=primitives[primitive]({dot,inputs,indices,attrs,config:env,op,size,shape,length,position,target,demand:sharing.get(i),
        selection:selection&&resolve(selection),prior:state.length?resolve(state[0]):undefined});
      if(ArrayBuffer.isView(result)){
        check((op.kind==='state'||result.length===length)&&result.every(Number.isFinite),'Invalid result '+label);
        observe?.(label,result.slice());
      }
      dot.join();
      if(selections.has(i)){
        const ids=Array.from(result);
        routes.push([op.key,ids]);
        dot.disclose(routed.get(i).flatMap(operand=>ids.map(index=>({operand,index}))),false);
      }
      values.push(result);
      if(e.fused!==undefined)for(const free of releases[e.fused])dot.give(values[free]);
      for(const free of releases[i])if(free!==e.fused)dot.give(values[free]);
    }
    const next=new Map(program.successors.map(({input,step})=>[input,values[step]]));
    for(const item of next.values())if(item?.key){
      observe?.('state.key',item.key.slice());observe?.('state.value',item.value.slice());
    }
    const key=identity({binding,position,predecessor:last?.key??null,activation,routes});
    return {key,next,routes,output:values.at(-1)};
  }
  const demand=executable.flatMap(e=>e.dependencies.flatMap(ref=>{
    if(ref.port===undefined||e.selection)return [];
    return [{operand:resources.get(ref.port),index:e.primitive==='dot'?0:'constant'}];
  }));
  const stage=Object.freeze({binding,requirements,eligible,
    probe:(dot,observe)=>compose([stage]).probe(dot,observe),
    session:(candidate,verify,observe,signal)=>compose([stage]).session(candidate,verify,observe,signal)});
  const contraction=executable.some(e=>e.primitive==='dot')?description.contraction:null;
  stages.set(stage,{binding,slots:program.successors.map(s=>s.input),contraction,broadcasts,external,demand,operations:new Set(program.plan.map(op=>op.key)),evaluate,inputShape,outputShape,input:program.inputs[0],root:program.plan.at(-1)});
  return stage;
}

const workspace=new Set(['dot','add','mul','sigmoid','double','softplus','scale','rms','l2','sum',
  'reduceWeighted','softmax','rotary']);
const stages=new WeakMap();

// The module and immutable representation account belong to the complete
// graph. Addresses travel along edges without hashing internal activations.
export function compose(sequence){
  const chain=Array.from(sequence);
  check(chain.length&&chain.every(s=>stages.has(s)),'Missing execution graph');
  const plans=chain.map(s=>stages.get(s));
  for(let i=1;i<plans.length;i++){
    const a=plans[i-1],b=plans[i];
    check(a.root.type===b.input.type&&a.outputShape.length===b.inputShape.length&&
      a.outputShape.every((n,j)=>n===b.inputShape[j]),'Incompatible transition edge');
  }
  for(const p of plans)for(const ref of p.external)check(
    ref.type===plans[0].input.type&&ref.shape.length===plans[0].inputShape.length&&
    ref.shape.every((n,i)=>n===plans[0].inputShape[i]),'Incompatible root dependency');
  const binding=chain.length===1?chain[0].binding:identity({composition:chain.map(s=>s.binding)});
  const requirements=Object.freeze([...new Map(chain.flatMap(s=>s.requirements.map(r=>[r.key,r]))).values()]);
  const demand=plans.flatMap(p=>p.demand);
  const domain=plans[0].input.kind=== 'index'?Uint32Array:Float32Array;
  function probe(dot,observe,signal){return execute(dot,observe,signal,false);}
  function execute(dot,observe,signal,verified){
    check(plans.every(p=>p.contraction===null||p.contraction===dot.contraction),
      'Incompatible contraction profile');
    check(planners.has(dot),'Unknown row provider');
    const sharing=plans.map(p=>planners.get(dot)(p.broadcasts));
    let states=new WeakMap(),roots=new Map(),busy=false,closed=false,hits=0;
    const archive=continuation(binding,plans.map(p=>p.slots),verified);
    const shared=new Map();
    let restored=new WeakMap();
    let equivalentHits=0,restores=0;
    const active=()=>check(!closed,'Inactive graph');
    function remember(index,key,handle){
      const ref=new WeakRef(handle);
      index.set(key,ref);
      cleanup.register(handle,{index,key,ref});
    }
    // The caller owns live continuations. An index entry holds neither
    // hidden states nor a strong reference to a completed continuation.
    const cleanup=new FinalizationRegistry(({index,key,ref})=>{
      if(index.get(key)===ref)index.delete(key);
    });
    function close(){
      closed=true;
      states=new WeakMap();
      roots.clear();shared.clear();restored=new WeakMap();
      if(!busy)dot.close();
    }
    if(signal){
      check(!signal.aborted,'Revoked authorization');
      signal.addEventListener('abort',close,{once:true});
    }
    function publish(layers,output,input,position,previous,prior){
      const predecessor=previous?.key??null;
      const key=layers.length===1?layers[0].key:identity({binding,position,
        predecessor,steps:layers.map(s=>s.key)});
      const successor=Object.freeze({key,position});
      states.set(successor,{layers,children:new Map(),output,input,predecessor,parents:prior?.layers.map(s=>s.key)??null,access:prior?.access});
      remember(prior?.children??roots,input,successor);
      if(prior?.shared)remember(prior.shared,input,successor);
      return {output:output.slice(),successor};
    }
    // Equal complete input state permits the same arithmetic. Reconstruct
    // provenance along the new path, including asymmetric routed operands.
    function derive(layers,prior,position,input){
      let activation=input;
      return layers.map(({routes,next},i)=>{
        const p=plans[i];
        const incoming=p.external.length?identity({activation,input}):activation;
        const key=identity({binding:p.binding,position,predecessor:prior?.layers[i].key??null,
          activation:incoming,routes});
        activation=identity({execution:key,result:p.root.key});
        return {key,next,routes};
      });
    }
    function predecessors(state){
      return state.parents?{layers:state.parents.map(key=>({key}))}:null;
    }
    function share(state,scope,subject){
      const equivalent=identity({scope,subject});
      let children=shared.get(equivalent)?.deref();
      if(!children){
        children=new Map();
        remember(shared,equivalent,children);
      }
      state.shared=children;
      for(const [input,ref] of state.children){
        const child=ref.deref();
        if(child)remember(children,input,child);
      }
    }
    function run(x,previous){
      check(!closed&&!busy,'Inactive or occupied graph');
      check(x instanceof domain&&x.length===product(plans[0].inputShape)&&x.every(Number.isFinite),
        'Invalid activation');
      const prior=previous===undefined?null:states.get(previous);
      check(previous===undefined||prior,'Unbound predecessor');
      const position=previous?previous.position+1:0;
      check(Number.isSafeInteger(position),'Invalid position');
      const index=prior?.children??roots;
      let value=x.slice(),activation=hash(value);
      const origin=value,input=activation,hit=index.get(input)?.deref();
      if(prior?.access)exclusive(prior.access);
      if(hit){
        ++hits;
        return {successor:hit,output:states.get(hit).output.slice()};
      }
      const equal=prior?.shared?.get(input)?.deref();
      if(equal){
        const other=states.get(equal);
        if(other.access)exclusive(other.access);
        const layers=derive(other.layers,prior,position,input);
        ++equivalentHits;
        return publish(layers,other.output,input,position,previous,prior);
      }
      busy=true;
      try{
        dot.disclose(demand);
        const layers=[];
        for(const [i,p] of plans.entries()){
          const incoming=p.external.length?identity({activation,input}):activation;
          const step=p.evaluate(dot,value,prior?.layers[i],position,incoming,
            observe&&((label,row)=>observe(label,row,i)),origin,sharing[i]);
          check(!closed,'Revoked authorization');
          layers.push({key:step.key,next:step.next,routes:step.routes});
          value=step.output;
          activation=identity({execution:step.key,result:p.root.key});
        }
        prior?.access?.();
        return publish(layers,value,input,position,previous,prior);
      }finally{busy=false;dot.end();if(closed)dot.close();}
    }
    run.close=close;
    function exclusive(action){
      check(!closed&&!busy,'Inactive or occupied graph');
      busy=true;
      try{return action();}finally{busy=false;if(closed)dot.close();}
    }
    run.retain=(handle,lease)=>exclusive(()=>{
      const state=states.get(handle);
      check(state,'Unbound predecessor');
      state.access?.();
      const result=archive.retain(lease,active,handle,state);
      share(state,lease.scope,result.equivalent);
      return Object.freeze(result);
    });
    run.restore=(address,lease)=>exclusive(()=>{
      // A restored capability is valid only under the lease which admitted
      // that root. Never use a live hit to bypass the new caller's grant.
      let byRoot=restored.get(lease);
      if(!byRoot){byRoot=new Map();restored.set(lease,byRoot);}
      const existing=byRoot.get(address)?.deref();
      if(existing){
        const state=states.get(existing);
        state.access();
        ++hits;
        return {successor:existing,output:state.output.slice(),resident:true};
      }
      const state=archive.restore(lease,active,address);
      state.access();
      const {key,position,output,equivalent,payload,costs}=state;
      check(ArrayBuffer.isView(output)&&output.length===product(plans.at(-1).outputShape),
        'Invalid continuation output');
      const expected=derive(state.layers,predecessors(state),position,state.input);
      check(expected.every((layer,i)=>layer.key===state.layers[i].key),'Invalid continuation lineage');
      const successor=Object.freeze({key,position});
      state.children=new Map();
      states.set(successor,state);
      remember(byRoot,address,successor);
      share(state,lease.scope,equivalent);
      restores++;
      return {successor,output:output.slice(),equivalent,payload,costs,resident:false};
    });
    // The application supplies measured schedules and an independently
    // trusted causal key. A failed winner is never retried by another path.
    run.resolve=(subject,offers)=>{
      check(!busy&&!closed,'Inactive or occupied graph');
      const options=[];
      for(const choice of offers){
        if(choice.subject!==subject)continue;
        const {handle,lease,address,previous,activation,schedule,capacity}=choice;
        if(handle){
          const state=states.get(handle);
          if(!state||handle.key!==subject)continue;
          options.push({subject,schedule,capacity,enabled:()=>true,use:()=>{
            state.access?.();++hits;
            return {successor:handle,output:state.output.slice()};
          }});
        }else if(lease){
          const request=Object.freeze({binding,scope:lease.scope,verified,action:'restore',subject:address});
          options.push({subject,schedule,capacity:lease.capacity,
            enabled:()=>!lease.signal.aborted&&lease.authorize(request)===true,
            use:()=>run.restore(address,lease)});
        }else if(activation instanceof domain){
          options.push({subject,schedule,capacity,
            enabled:()=>previous===undefined||states.has(previous),
            use:()=>run(activation,previous)});
        }
      }
      const {offer,costs}=exclusive(()=>selectRealization(subject,options));
      const result=offer.use();
      check(result.successor.key===subject,'Unexpected causal result');
      return {...result,schedule:costs};
    };
    run.stats=()=>({...dot.stats(),hits,restores,equivalentHits});
    run.address=(handle,stage,operation)=>{
      active();
      const edge=states.get(handle)?.layers[stage],plan=plans[stage];
      check(edge&&plan.operations.has(operation),'Unknown computation');
      states.get(handle).access?.();
      return identity({execution:edge.key,result:operation});
    };
    return Object.freeze(run);
  }
  function session(candidate,verify,observe,signal){
    check(plans.every(p=>p.contraction===null||p.contraction===arithmetic),
      'Incompatible contraction profile');
    check(candidate.module instanceof Uint8Array,'Missing executable');
    const module=new Uint8Array(candidate.module);
    const provider=identity({binding,arithmetic,wasm:kappa(module)});
    check(signal instanceof AbortSignal&&!signal.aborted&&candidate.provider===provider&&
      chain.every(s=>s.eligible([candidate],verify).length===1),'Unverified transition provider');
    const wasm=new WebAssembly.Instance(new WebAssembly.Module(module)).exports;
    return execute(contractRows(wasm,candidate.capacity),observe,signal,true);
  }
  return Object.freeze({binding,requirements,probe,session});
}
