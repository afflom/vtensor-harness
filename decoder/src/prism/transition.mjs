// Ordered numerical realization for the decoder conformance trials.
// Program order, operands, index substitution and state outputs come from
// lower(). No branch in the evaluator dispatches on model or tensor name.
import {rankProvider} from './rank-provider.mjs';
import {extentFor} from './representation.mjs';
import {normalized,counters} from './ordered-attention.mjs';
import {occurrences,dependencies as edges,references,realize} from './realizations.mjs';
import {operandArena} from './operand-link.mjs';
import {operands as operandProofs} from './operand-proofs.mjs';
import {planeDomain,planePlan,planeProvider} from './planes.mjs';
import {projectionMapping} from './projection-mapping.mjs';
import {encodedArithmetic} from './contractions.mjs';
import {beginFrame,stateView} from './recurrent-state.mjs';
import {encodeHalf,decodeHalf,leastNormal} from './half.mjs';
import {activationGraph,knownLaws,nonlinearLaws,isActivationGraph} from './activation-graph.mjs';
import {argmax,poolDomain,selectPools,top} from './selection.mjs';
import {bindIncidence} from './incidence.mjs';
import {visible,onlineMean,scores,weighted as weightedView} from './attention.mjs';
import {rows} from './rows.mjs';
import {obligations} from './decoder-admission.mjs';
import {continuation,selectRealization} from './continuation.mjs';
import {historyProvider,historyView,sequence as rowSequence} from './history.mjs';
import {causalResidency,statePayloads} from './state-payloads.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import {identity} from './intent.mjs';
import {arithmetic,canContract} from './decoders.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';

function check(ok,message){if(!ok)throw Error(message);}
const f=Math.fround;
const empty=new Float32Array(0);
function vector(n,fn,target=new Float32Array(n)){
  for(let i=0;i<n;i++)target[i]=fn(i);
  return target;
}
const map=(x,fn,y)=>vector(x.length,i=>fn(x[i]),y);
const product=xs=>xs.reduce((a,b)=>a*b,1);
const {sigmoid}=rows;
const tag=format=>format==='BF16'?-1:format;
const maxWord=Uint32Array.of(-1)[0];
const positive=x=>Number.isSafeInteger(x)&&x>0;
const hash=x=>kappa(new Uint8Array(x.buffer,x.byteOffset,x.byteLength));

// One account covers the retained payloads, row scratch and borrowed
// workspaces, including the numerical leaves of each causal root.
// Copies returned to callers have separate ownership.
const payloadProviders=new WeakMap(),mappings=new WeakMap();
const rowGrants=new WeakMap();
const mapped=new WeakSet(),planners=new WeakMap(),histories=new WeakMap();
// Boundary observations require values only for returned positions.
// Ordinary observers retain their existing per-position contract.
const boundaries=new WeakSet(),filters=new WeakSet();
export function returnedObservations(labels,receive){
  const observer=observations(labels,receive);
  boundaries.add(observer);
  return observer;
}
export function observations(labels,receive){
  const wanted=new Set(labels);
  const observer=(label,value,stage)=>receive(label,value,stage);
  filters.add(observer);
  observer.wants=label=>wanted.has(label);
  return Object.freeze(observer);
}
export {encodedArithmetic} from './contractions.mjs';
export function contractRows(wasm,capacity,contraction=arithmetic,formats) {
  const profiles=new Set(Array.isArray(contraction)?contraction:[contraction]);
  const admitted=profiles.size===1?[...profiles][0]:Object.freeze([...profiles].sort());
  const api=['encode','input_bytes','codec'];
  const packets=api.every(k=>typeof wasm[k]==='function');
  const coefficient=typeof wasm.project_ordered==='function';
  const destinations=['encode_into','project_into','project_ordered_into'];
  const split=destinations.every(k=>typeof wasm[k]==='function');
  check(coefficient?split&&packets:destinations.every(k=>wasm[k]===undefined),'Incomplete projection ABI');
  const separate=api.every(k=>wasm[k]===undefined)&&wasm.project_ordered===undefined;
  check(typeof wasm.row_bytes==='function'&&typeof wasm.project==='function'&&profiles.size>0&&
    [...profiles].every(p=>p===encodedArithmetic?packets:p===arithmetic&&(packets&&coefficient||separate)),
    'Incompatible projection ABI');
  const ranked=typeof wasm.rank_stride==='function';
  check(ranked===(typeof wasm.rank_into==='function')&&(!ranked||split),'Incomplete signed-rank ABI');
  const ranks=ranked&&admitted===encodedArithmetic;
  const {memory,row_bytes,__heap_base}=wasm;
  const heap=__heap_base.value>>>0;
  const page=1<<16; // WebAssembly page, in bytes.
  const word=Float32Array.BYTES_PER_ELEMENT;
  // Canonicalize only the verified physical alias. The numerical
  // reduction belongs to the consumer, not the immutable row allocation.
  const representation=format=>{
    const tag=format==='BF16'?30:format;
    return formats?.()[tag]?.key??tag;
  };
  return rowProvider({memory,heap,unit:page,addressable:maxWord-heap,contraction:admitted,representation,ranks,
    grow:extra=>memory.grow(Math.ceil(extra/page)),
    layout(format,width,profile){
      check(profiles.has(profile),'Unbound projection arithmetic');
      const packed=profile===encodedArithmetic;
      const project=wasm.project;
      check(width<=maxWord,'Invalid wasm32 matrix');
      // Safetensors BF16 and GGML BF16 have the same little-endian
      // coefficient representation. The admitted law controls the input.
      if(packets&&format===tag('BF16'))format=30;
      if(formats){
        const view=formats()[format];
        check(view&&width%view.lanes===0&&row_bytes(format,width)>>>0===width/view.lanes*view.bytes,
          'Unproven resident representation');
      }
      const extra=packed?wasm.input_bytes(format,width)>>>0:0;
      check(!packed||extra>0,'Unbound activation codec');
      if(split){
        // Only the executable activation survives. The source staging
        // span becomes the result span after the conversion completes.
        const prepare=packed?width*word:0;
        const input=packed?extra:width*word;
        const into=packed?wasm.project_into:wasm.project_ordered_into;
        const rankStride=ranks?wasm.rank_stride(format,width)>>>0:0;
        const rank=rankStride?{basis:[format,width,rankStride].join('/'),rankStride,
          project(raw,at,n,start,y,index,scratch,verify){
            wasm.rank_into(format,width,raw,at,n,start,scratch);
            const data=new Float32Array(memory.buffer,scratch,n);
            if(verify){
              const start=performance.now();
              for(let j=0;j<n;j++)check(Object.is(data[j],y[index+j]),'Invalid signed-rank projection');
              return (performance.now()-start)*1000;
            }else y.set(data,index);
          }}:undefined;
        return {rank,codec:packed?wasm.codec(format):arithmetic,stride:row_bytes(format,width)>>>0,
          input,output:word,alignment:packed&&!ranks?1:word,weightAlignment:1,maxSpan:maxWord>>>1,
          destination:word,prepare,
          encode(start,x,scratch){
            new Float32Array(memory.buffer,packed?scratch:start,width).set(x);
            if(packed)wasm.encode_into(format,width,scratch,start);
          },
          contract(at,n,start,y,index,scratch){
            into(format,width,at,n,start,scratch);
            y.set(new Float32Array(memory.buffer,scratch,n),index);
          }};
      }
      const input=(width+Math.ceil(extra/word))*word;
      return {codec:packed?wasm.codec(format):arithmetic,stride:row_bytes(format,width)>>>0,input,output:word,
        alignment:word,weightAlignment:1,maxSpan:maxWord>>>1,
        encode(start,x){
          new Float32Array(memory.buffer,start,width).set(x);
          if(packed)wasm.encode(format,width,start);
        },
        contract(at,n,start,y,index){
          const result=(packets?project(format,width,at,n,start):project(at,format,width,n,start))>>>0;
          y.set(new Float32Array(memory.buffer,result,n),index);
        }};
    }
  },capacity);
}

// Providers supply physical layout, activation encoding and the reduction.
// Rows, selection, residency and leases follow the same causal schedule.
export function rowProvider({memory,heap,unit=Uint8Array.BYTES_PER_ELEMENT,addressable,contraction,grow,layout,ranks=false,representation=format=>format},capacity) {
  check(positive(capacity)&&positive(heap)&&positive(addressable)&&positive(heap+addressable),
    'Missing provider grant');
  check(!mapped.has(memory),'Executable memory already bound');
  const limit=capacity;
  let grant=limit;
  // Only guest spans require addresses in the projection memory. The
  // physical grant covers those spans and separate host buffers together.
  const pool=causalResidency(capacity),entries=new Map();
  let keys=new WeakMap();
  pool.map(heap,addressable,()=>new Uint8Array(memory.buffer));
  mapped.add(memory);
  const payloads=statePayloads(pool);
  payloadProviders.set(dot,payloads);
  const historiesHere=historyProvider(pool);
  histories.set(dot,historiesHere);
  const mapping=projectionMapping({memory,heap,unit,addressable,grow,coordinate,
    available:()=>capacity-pool.stats().poolLiveBytes,
    frontier(){
      let end=heap;
      for(const item of entries.values())if(item.mapped)end=Math.max(end,item.at+(item.physical??item.bytes));
      return end;
    }});
  const signed=ranks?rankProvider(pool,mapping):undefined;
  if(signed)dot.cut=signed.reset;
  mappings.set(dot,mapping);
  function place(size){
    pool.makeRoom(size);
    const ptr=pool.acquire(size);
    try{
      mapping.extend(ptr+size);
      return ptr;
    }catch(error){pool.vacate(ptr);throw error;}
  }
  const descriptor=w=>identity({address:w.address,shape:w.shape,format:representation(w.format),bytes:w.bytes});
  const stats={shapeIndependentHits:0,activations:0,activationHits:0,activationBytesAvoided:0,reads:0,bytes:0,reused:0,avoidedBytes:0,installMicros:0,products:0,inputBytes:0,directBytes:0,stagedBytes:0};
  // Each physical interval belongs to one logical ordinal. A change in
  // grant or transfer geometry never invalidates an already resident row.
  const history=new Map(),intervals=new Map();
  let tick=0,closed=false;
  const clock=()=>tick;
  dot.disclose=(dependencies,start=true)=>{
    if(start)pool.schedule();
    const resolved=new Set();
    let missing=0;
    for(const [i,w] of dependencies.entries()){
      const base=coordinate(w.operand)+'/'+w.index;
      const current=entries.get(base);
      if(current)pool.demand(current.offer,i+1);
      let supplied=0;
      for(const part of intervals.get(base)?.values()??[]){
        pool.demand(part.offer,i+1);
        supplied+=part.bytes;
      }
      if(!start&&!current&&!resolved.has(base)){
        resolved.add(base);
        missing+=w.operand.bytes/w.operand.shape[2]-supplied;
      }
    }
    if(!start)mapping.cover(missing);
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
    const resource=coordinate(w),key=resource+'/'+index;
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
    const item={bytes};
    const remove=()=>{
      if(item.mapped)mapping.adjust(resource,-bytes,item.at+(item.physical??bytes),-(item.physical??bytes));
      entries.delete(key);
      if(span){
        const group=intervals.get(span.base);
        group?.delete(span.start);
        if(!group?.size)intervals.delete(span.base);
      }
    };
    const drop=()=>{
      if(item.handle!==undefined)pool.vacate(item.handle);
      remove();
    };
    if(signed)item.remove=remove;
    if(index!=='constant')item.handle=place(charge);
    try{
      item.offer=pool.claim(charge,()=>({restore:item.micros,write:0}),drop,item.handle,true);
      if(previous!==undefined)pool.observe(item.offer,previous,clock);
      const start=performance.now();
      prepare(item);
      item.micros=Math.ceil((performance.now()-start)*1000);
      if(signed&&previous!==undefined)signed.restored(item.micros);
      stats.installMicros+=item.micros;
      stats.bytes+=bytes;
      ++stats.reads;
      if(item.handle!==undefined){mapping.adjust(resource,bytes,item.at+bytes);item.mapped=true;}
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
  // Immutable bound operands resolve the executable layout once per
  // arithmetic contract. Mutable caller views have no such lifetime.
  let geometries=new WeakMap();
  function geometry(w,profile){
    if(!Object.isFrozen(w)||!Object.isFrozen(w.shape))return layout(tag(w.format),w.shape[0],profile);
    let plans=geometries.get(w);
    if(!plans){plans=new Map();geometries.set(w,plans);}
    if(!plans.has(profile))plans.set(profile,layout(tag(w.format),w.shape[0],profile));
    return plans.get(profile);
  }
  const admitted=new WeakSet();
  planners.set(dot,requests=>{
    const bySource=new Map(),plan=new Map();
    for(const {i,source,w,profile} of requests){
      const width=w.shape[0];
      const {input,alignment,codec}=geometry(w,profile);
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
  function dot(w,x,ids,y,demand,profile=contraction){
    const [width,rows=1,units]=w.shape;
    check(w.shape.length<=3&&[width,rows].every(positive),'Invalid encoded matrix');
    check((units===undefined)===(ids==null),'Missing or spurious selection');
    const {rank,stride,input,output,alignment,weightAlignment,maxSpan,encode,contract,destination,prepare=0}=geometry(w,profile);
    check([stride,input,alignment,weightAlignment,maxSpan].every(positive)&&
      Number.isSafeInteger(output)&&output>=0&&Number.isSafeInteger(prepare)&&prepare>=0&&
      (destination===undefined?prepare===0:positive(destination)&&positive(output)),'Invalid matrix layout');
    const bytes=stride*rows;
    check(positive(bytes)&&positive(w.bytes)&&bytes===w.bytes/(units??1),'Invalid encoded matrix span');
    const count=ids?.length??1;
    check(positive(count) && (!ids||new Set(ids).size===count&&
      ids.every(i=>Number.isSafeInteger(i)&&i>=0&&i<units)),'Invalid selected rows');
    check(x.length===width||x.length===width*count,'Invalid dot input');
    check(!closed,'Closed provider');
    // Respect the kernel's span limit and both alignment obligations.
    // Workspaces and borrowed constants remain pinned for this operation.
    let room=capacity-historiesHere.live-payloads.live;
    for(const cell of active.values())room-=cell.offer.bytes;
    for(const offer of borrowed)room-=offer.bytes;
    room=Math.min(room,addressable);
    if(demand!==undefined)check(admitted.has(demand)&&x.length===width,'Invalid activation lease');
    const group=demand?.group;
    let cell=saved.get(group);
    const overhead=input+alignment-1,pad=weightAlignment-1;
    const extent=w.extent??bytes;
    check(positive(extent),'Invalid provider extent');
    // With an adjacent-output ABI, a shorter span can service a taller
    // projection by advancing the output ordinal. Re-encode only when
    // the retained span and one row can no longer coexist.
    if(cell&&!destination&&cell.bytes+stride+pad>room){
      drop(cell);
      cell=undefined;
    }
    const hit=!!cell;
    const extra=destination?destination-1:0;
    const adjacent=hit&&!destination&&output>0;
    const available=room-(adjacent?cell.bytes:overhead)-pad-extra;
    const work=hit?0:prepare;
    const limitRows=Math.min(rows,Math.floor(available/(stride+(adjacent?0:output))),
      Math.floor(maxSpan/stride),Math.max(1,Math.floor(extent/stride)));
    // Balance only undisclosed physical intervals. Previously retained
    // spans keep both their address and their original dispatch limit.
    let transfer=limitRows;
    if(limitRows>0&&limitRows<rows&&!adjacent){
      const prefix=coordinate(w)+'/';
      let fresh=true;
      for(let s=0;s<count&&fresh;s++){
        const key=prefix+(ids?.[s]??0);
        fresh=!entries.has(key)&&!intervals.has(key);
      }
      if(fresh)transfer=extentFor(rows,limitRows);
    }
    const batch=adjacent?Math.min(transfer,Math.floor((cell.bytes-overhead)/output)):transfer;
    check(batch>0&&work<=available,'Insufficient residency for an encoded row');
    y??=new Float32Array(count*rows);
    const scratch=overhead+(destination?0:batch*output);
    if(hit){
      pool.touch(cell.offer);
      pool.consume(cell.offer);
      if(cell.rows!==rows)++stats.shapeIndependentHits;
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
    const resource=coordinate(w);
    const forecast=rank?signed.observe(resource,ids??[0]):undefined;
    let complete=false,temporary;
    function destinationFor(bytes){
      if(temporary?.bytes===bytes)return;
      if(temporary){drop(temporary);temporary=undefined;}
      const size=extra+bytes;
      const ptr=place(size);
      try{
        temporary={bytes,start:Math.ceil(ptr/destination)*destination,
          offer:pool.claim(size,()=>({write:0,restore:0}),()=>pool.vacate(ptr),ptr)};
      }catch(error){pool.vacate(ptr);throw error;}
    }
    try{
      for(let s=0;s<count;s++){
        const ordinal=ids?.[s]??0;
        const base=resource+'/'+ordinal;
        // Row outputs are independent. Consume present intervals before
        // any miss can retire them. Position and inner-product order stay fixed.
        if(!hit&&(!s||x.length!==width)){
          if(work)destinationFor(Math.max(work,batch*output));
          const begin=demand?performance.now():0;
          encode(start,x.subarray(s*width,(s+1)*width),temporary?.start);
          if(demand)cell.micros=Math.ceil((performance.now()-begin)*1000);
          ++stats.activations;
          stats.inputBytes+=width*x.BYTES_PER_ELEMENT;
        }
        if(destination)destinationFor(batch*output);
        for(const [first,end] of schedule(base,rows,transfer)){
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
            const issue=(raw,prepared,verify)=>{
              let checks=0;
              // Each immutable interval survives changes in output grant.
              for(let i=0;i<length;i+=batch){
                const n=Math.min(length-i,batch),index=s*rows+first+i;
                if(prepared)checks+=rank.project(raw?raw+i*stride:0,prepared+i*rank.rankStride,
                  n,start,y,index,temporary.start,verify)??0;
                else contract(raw+i*stride,n,start,y,index,temporary?.start);
              }
              return checks;
            };
            if(rank)signed.execute({basis:rank.basis,rankStride:rank.rankStride,stride,
              length,batch,item,forecast:forecast(ordinal),issue,
              replace(offer,at,physical){
                const old=item.offer;
                mapping.adjust(resource,-size,item.at+size);
                // The observed return belongs to the logical operand.
                if(old.revisit)pool.observe(offer,tick-old.revisit(),clock);
                pool.unpin(old);pool.release(old);pool.vacate(item.handle);
                item.at=item.handle=at;
                item.offer=offer;item.ranked=true;item.physical=physical;
                mapping.adjust(resource,size,at+physical,physical);
              }});
            else issue(item.at,0);
          }finally{pool.unpin(item.offer);}
        }
        ++stats.products;
      }
      complete=true;
    }finally{
      if(temporary)drop(temporary);
      if(complete&&demand?.next){
        cell.rows=rows;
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
  let attention;
  dot.attend=(inputs,y,kernels)=>{
    attention??=counters();
    if(kernels?.laws===nonlinearLaws)return kernels.attention(inputs,y,attention);
    // A completed intermediate is already charged. Take the smallest
    // idle view covering the demand or the largest useful partial view.
    const {count,heads}=inputs[1],demand=heads*count;
    let words=0;
    for(const [size,ready] of idle)if(ready.size&&
      (words<demand?size>words:size>=demand&&size<words))words=size;
    const work=words?dot.take(words):empty;
    try{
      return normalized(inputs,y,work,(n,width)=>{
        for(let j=0;j<n;j+=width)rows.probabilities(width,work,j,work,j);
      },undefined,attention);
    }finally{if(words)dot.give(work);}
  };
  const borrowed=new Set();
  dot.join=()=>{for(const offer of borrowed)pool.unpin(offer);borrowed.clear();};
  const planes=planeProvider(pool);
  dot.rotate=planes.execute;
  dot.end=()=>{
    planes.end();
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
  Object.defineProperty(dot,'contraction',{value:contraction});
  dot.stats=()=>({...stats,...(signed?{rank:signed.stats()}:{}),...(attention?{attention:{...attention}}:{}),planes:planes.stats(),mapping:mapping.stats(),payloads:payloads.stats(),history:historiesHere.stats(),...pool.stats(),linearBytes:memory.buffer.byteLength});
  dot.reserve=bytes=>{
    check(Number.isSafeInteger(bytes)&&bytes>=0&&bytes<grant,'Insufficient activation capacity');
    dot.resize(grant-bytes);
  };
  dot.resize=bytes=>{
    check(bytes<=grant,'Exceeded provider grant');
    pool.resize(bytes);capacity=bytes;
  };
  // Only the owner of this verified row guest can change its session
  // grant. Mutable scratch and outstanding causal edges cannot migrate.
  rowGrants.set(dot,{
    bind(program){signed?.bind(program);},
    lend(bytes){
      check(!closed&&positive(bytes)&&bytes<=limit,'Invalid projection grant');
      pool.schedule();
      pool.resize(bytes);
      grant=capacity=bytes;
    },
    park(){
      dot.end();
      const state=dot.stats();
      check(!state.history.live&&!state.payloads.live&&!state.payloads.nodes,'Occupied projection grant');
      for(const cells of idle.values())for(const cell of cells)pool.release(cell.offer);
      idle.clear();
      geometries=new WeakMap();
      keys=new WeakMap();
      pool.schedule();
    }
  });
  dot.close=()=>{
    closed=true;
    dot.end();
    historiesHere.close();
    payloads.close();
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
function half(view,offset){return decodeHalf(view.getUint16(offset,true));}
function parameterBytes(format,n){
  if(format===0)return Float32Array.BYTES_PER_ELEMENT*n;
  if(format===1||format==='BF16'||format===30)return Uint16Array.BYTES_PER_ELEMENT*n;
  const codec=tableCodecs.get(format);
  check(codec&&n%codec.width===0,'Unsupported parameter encoding');
  return n/codec.width*(Uint16Array.BYTES_PER_ELEMENT+codec.width*codec.bits/8);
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

const indexed=({inputs,incidence,target})=>incidence.apply(inputs,target);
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
  signedRootGate:({inputs:[scores],config,attrs,kernels})=>{
    const scale=f(1/Math.sqrt(config[attrs.width]));
    const raw=rows.signedRoot(scores.length,scores,0,scale,f(attrs.minimum),new Float32Array(scores.length),0);
    return kernels?kernels.sigmoid(raw):map(raw,sigmoid);
  },
  poolKeys:c=>{
    const {inputs:[x,w],prior,config,kernels,dot}=c;
    const {pool,idx}=config;
    const count=(prior?.count??0)+1;
    const partial=vector(idx,i=>x[i]+(prior?.partial?.[i]??0));
    const previous=prior?.done??null;
    if(count<pool)return {count,partial,done:previous};
    const scale=f(1/pool);
    const normalized=normalize({inputs:[map(partial,v=>v*scale),w],attrs:{epsilon:'epsilon'},
      config,shape:[idx],kernels},false);
    const row=dot.rotate(c,normalized);
    return {count:0,done:{row,previous,ordinal:(previous?.ordinal??-1)+1}};
  },
  selectPools,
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
  argmax,
  divide:({inputs:[x],attrs,config,target})=>rows.divide(x.length,x,0,f(config[attrs.by]),target??new Float32Array(x.length),0),
  tanh:({inputs:[x],target})=>rows.tanh(x.length,x,0,target??new Float32Array(x.length),0),
  dot:({dot,inputs:[w,x],selection,target,demand,profile})=>dot(w,x,selection,target,demand,profile),
  add:indexed,
  mul:indexed,
  sigmoid:({inputs:[x],target,kernels})=>kernels?kernels.sigmoid(x,target):map(x,sigmoid,target),
  double:({inputs:[x],target})=>rows.double(x.length,x,0,target??new Float32Array(x.length),0),
  silu:({inputs:[x],shape:[n],kernels,target})=>kernels.silu(x,n,target),
  swiglu:({inputs:[x,b],shape:[n],kernels,target})=>kernels.swiglu(x,b,n,target),
  softplus:({inputs:[x],kernels,target})=>kernels?.laws===nonlinearLaws?
    kernels.softplus(x,target):map(x,rows.softplus,target),
  scale:({inputs:[x],attrs,config,target})=>rows.scale(x.length,x,0,f(config[attrs.by]),target??new Float32Array(x.length),0),
  view:({inputs:[x]})=>x,
  slice:({inputs:[x],attrs,config,length})=>{
    const start=attrs.after.reduce((n,a)=>n+config[a],0);
    check(Number.isSafeInteger(start)&&start>=0&&start+length<=x.length,'Invalid split');
    return x.subarray(start,start+length);
  },
  rms:c=>normalize(c,false),
  l2:c=>normalize(c,true),
  sum:indexed,
  wideSum:indexed,
  reduceWeighted:c=>ArrayBuffer.isView(c.inputs[0])?indexed(c):
    weightedView(c.inputs[0],c.inputs[1],c.target??new Float32Array(c.length)),
  softmax:({inputs:[x],shape:[width],target,kernels,dot})=>{
    if(kernels?.laws===nonlinearLaws){
      // A visible row can grow when context extends. Reserve the actual
      // row, irrespective of how many other heads consume the span.
      const bytes=kernels.reserve(width);
      dot.reserve(bytes);
      return kernels.softmax(x,width,target);
    }
    const y=target??new Float32Array(x.length);
    check(positive(width)&&x.length%width===0,'Invalid probability domain');
    for(let offset=0;offset<x.length;offset+=width)rows.probabilities(width,x,offset,y,offset);
    return y;
  },
  top,
  renormalize:({inputs:[x,ids],kernels,target})=>{
    // The GGML normalized router narrows its wide reduction once and
    // clamps the denominator at the IEEE binary16 normal boundary.
    const out=target??new Float32Array(ids.length);
    return kernels?.laws===nonlinearLaws?
      rows.wideRoute(ids.length,x,0,ids,leastNormal,out,0):rows.route(ids.length,x,0,ids,out,0);
  },
  spectrum:c=>c.dot.rotate(c,c.inputs[0],c.target),
  rotary:c=>c.dot.rotate(c,c.inputs[0],c.target),
  // Store each KV row only once. Grouped heads borrow views of that row.
  appendHalf:c=>primitives.append({...c,inputs:c.inputs.map(encodeHalf)}),
  onlineMean,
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
  scaledDot:scores,
  conv:({inputs:[x,w],prior,history,relation,target})=>history.project(relation,prior,x,w,target),
  shift:({inputs:[x],prior,history,relation})=>history.advance(relation,prior,x),
  delta:({inputs:[k,v,g,b],prior,config:{heads,groups,d}})=>{
    check(prior.length===heads*d*d&&v.length===heads*d&&k.length===groups*d&&
      g.length===heads&&b.length===heads,'Invalid gated delta domain');
    const y=new Float32Array(prior.length);
    for(let h=0;h<heads;h++){
      const decay=f(Math.exp(g[h])),base=(h%groups)*d;
      for(let i=h*d;i<(h+1)*d;i++){
        const offset=i*d;
        rows.delta(d,prior,offset,k,base,decay,v[i],b[h],y,offset);
      }
    }
    return y;
  },
  readout:({inputs:[state,q],config:{groups,d},length})=>{
    const scale=f(1/Math.sqrt(d));
    return vector(length,i=>{
      const base=(Math.floor(i/d)%groups)*d;
      return rows.readout(d,state,i*d,q,base,scale);
    });
  },
};
function normalize({inputs:[x,w],attrs,config,shape:[n],target,kernels},l2){
  const y=target??new Float32Array(x.length);
  const eps=config[attrs.epsilon];
  check(positive(n)&&x.length%n===0&&Number.isFinite(eps)&&eps>0&&
    (!w||!l2&&w.length===n),'Invalid normalization');
  if(l2&&kernels?.laws===nonlinearLaws){
    const scale=f(1/f(Math.sqrt(f(n))));
    kernels.normalize(x,n,f(f(eps)/f(n)),y);
    rows.scale(y.length,y,0,scale,y,0);
    return y;
  }
  if(kernels&&!l2){
    kernels.normalize(x,n,eps,y);
    if(w)for(let i=0;i<y.length;i+=n)rows.affineWeight(n,y,i,w,0,Number(!!attrs.centered),y,i);
    return y;
  }
  const plain=l2?rows.l2:rows.rms;
  for(let offset=0;offset<x.length;offset+=n){
    if(w)rows.weightedRms(n,x,offset,w,0,eps,Number(!!attrs.centered),y,offset);
    else plain(n,x,offset,eps,y,offset);
  }
  return y;
}
export function bindTransition(description,parameters,operands){
  const {program,axes,labels,laws}=description;
  check(laws==null||knownLaws(laws),'Unknown activation laws');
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
  const executable=plan.map((record,i)=>{
    const {op,dependencies,selection,state}=occurrences(record,plan);
    const {primitive,attrs,arithmetic:profile}=JSON.parse(op.meaning);
    const expected=primitive==='dot'?description.contraction:
      laws&&Object.hasOwn(laws,primitive)?laws[primitive]:arithmetic;
    check((profile===arithmetic||isLabel(6,profile))&&profile===expected&&
      Object.hasOwn(primitives,primitive),'Unavailable arithmetic');
    const sources=op.sources.map(key=>dims.get(key));
    if(primitive==='silu'||primitive==='swiglu')check(laws===nonlinearLaws&&
      sources.every(a=>a.length===op.axes.length&&a.every((axis,j)=>axis===op.axes[j])),
      'Incompatible vector activation axes');
    if(primitive==='dot'){
      const w=resources.get(dependencies[0].port);
      check(w&&canContract(w.format),'Unsupported contraction encoding');
    }
    for(const ref of dependencies)if(ref.port!==undefined&&primitive!=='dot'){
      const w=resources.get(ref.port);
      check(w.bytes===parameterBytes(w.format,product(w.shape)),'Unsupported parameter encoding');
    }
    dims.set(op.key,op.axes);
    return {op,primitive,attrs,sources,dependencies,selection,state,label:labels[i],plane:planeDomain(primitive,attrs,config,profile)};
  });
  const side=program.inputs.slice(1).filter(p=>p.kind==='index');
  check(program.inputs.length===program.successors.length+side.length+1,'Incomplete transition');
  const external=side.map(p=>({type:p.type,shape:p.axes.map(i=>config[names[i]])}));
  if(config.heads!==undefined)check(positive(config.groups)&&positive(config.heads)&&
    config.heads%config.groups===0,'Inconsistent head grouping');
  const requirements=family.requirements();
  const eligible=(providers,verify)=>family.eligible(providers,verify);
  const axesOfViews=new Set(executable.flatMap(e=>
    ['keys','values','selectPools'].includes(e.primitive)?[e.op.axes.at(-1)]:[]));
  const dynamic=i=>axesOfViews.has(i);
  const selectors=executable.flatMap((e,i)=>e.primitive==='selectPools'?[i]:[]);
  const domain=selectors.length?poolDomain(config):undefined;
  for(const i of selectors){
    const e=executable[i];
    check(e.op.axes.length===1&&e.dependencies.length===2&&
      product(e.sources[0].map(j=>config[names[j]]))===config.idx*config.idxHeads&&
      executable[e.dependencies[1].step]?.primitive==='poolKeys','Invalid pooled query');
  }
  const inputShape=program.inputs[0].axes.map(i=>config[names[i]]);
  const outputShape=program.plan.at(-1).axes.map(i=>config[names[i]]);
  check([...inputShape,...outputShape].every(positive),'Invalid interface axes');
  const owners=[],escape=new Set();
  for(const [i,e] of executable.entries()){
    const {primitive,dependencies,op}=e;
    const alias=primitive==='slice'||primitive==='view';
    const owner=alias?owners[dependencies[0].step]:i;
    owners.push(owner);
    if(op.kind==='state'&&primitive==='append')for(const d of edges(e))escape.add(owners[d]);
    if(op.kind!=='number'||alias)escape.add(i);
    e.dynamic=[...op.axes,...op.reduction,...e.sources.flat()].some(dynamic);
  }
  escape.add(owners.at(-1));
  function geometry(e,size){
    const {op,primitive,sources}=e;
    const shape=op.axes.map(size),length=product(shape);
    const incidence=primitives[primitive]===indexed||primitive==='reduceWeighted'?
      bindIncidence(primitive,op,sources,size):null;
    return {shape,length,incidence};
  }
  for(const e of executable)if(!e.dynamic)e.geometry=geometry(e,i=>config[names[i]]);
  const needsLaws=!!laws&&executable.some(e=>Object.hasOwn(laws,e.primitive));
  const {physical,order:sequence}=realize(executable,program.successors,laws,config);
  // The guest reuses one row span between calls. Price the largest
  // live incidence once across a composition, including any fused view.
  function scratchWords(e){
    if(e.combine==='hyper')return 2*e.span+e.geometry.length;
    if(!Object.hasOwn(laws,e.primitive)||e.projected)return 0;
    if(['onlineMean','appendHalf','wideSum','renormalize'].includes(e.primitive))return 0;
    if(e.primitive==='softmax'&&!e.geometry)return 0;
    const n=e.primitive==='delta'?config.d*(config.d+4):
      e.primitive==='swiglu'?2*e.geometry.length:
      e.primitive==='softmax'?e.geometry.shape[0]:
      e.primitive==='poolKeys'?config.idx:e.geometry?.length;
    check(positive(n),'Unbound activation extent');
    return n;
  }
  const activationWords=needsLaws?physical.reduce((peak,e)=>Math.max(peak,scratchWords(e)),0):0;
  // One ordinal records each selection, irrespective of how many siblings
  // consume it. Input and successor addresses propagate through composition.
  const selections=new Set(executable.flatMap(e=>e.selection?.step===undefined?[]:[e.selection.step]));
  const broadcasts=executable.flatMap(({op,primitive,sources,dependencies},i)=>{
    if(primitive!=='dot')return [];
    const w=resources.get(dependencies[0].port);
    if(product(sources[1].map(j=>config[names[j]]))!==w.shape[0])return [];
    return [{i,source:op.sources[1],w,profile:description.contraction}];
  });
  // Join a convolution with the writer of its own predecessor slot by
  // operand identity. The time axis is a domain, never a copied prefix.
  const sequences=new Map();
  for(const e of executable)if(e.primitive==='conv'){
    const slot=e.state[0]?.input;
    const writer=program.successors.find(s=>s.input===slot);
    const shift=writer&&executable[writer.step];
    const {kernel,channels}=config;
    const stride=e.attrs.stride?config[e.attrs.stride]:1;
    check(e.state.length===1&&shift?.primitive==='shift'&&shift.state.length===1&&
      shift.op.sources[0]===e.op.sources[0]&&e.geometry?.length===channels&&
      product(e.sources[0].map(i=>config[names[i]]))===channels&&
      !sequences.has(slot),'Unbound causal row relation');
    const relation=rowSequence({channels,kernel,stride,words:config.initial[slot]});
    sequences.set(slot,relation);
    shift.relation=e.relation=relation;
  }
  for(const e of executable)if(e.primitive==='shift')check(e.relation,'Unbound history writer');
  const recurrent=new Map();
  if(laws===nonlinearLaws)for(const i of sequence)if(executable[i].query){
    const e=executable[i];
    const input=e.state[0].input;
    check(!recurrent.has(input),'Conflicting recurrent writer');
    recurrent.set(input,config.initial[input]);
  }
  // The lowered writer identifies which state already lives in the
  // activation guest or in segmented history. Other state joins the
  // same payload graph directly, irrespective of its numerical codec.
  const managed=slot=>!sequences.has(slot)&&!recurrent.has(slot);
  for(const {step,input} of program.successors)executable[step].anchor=managed(input);
  // A causal prefix needs the writers that survive into the next position
  // and the selections committed by provenance. The projected value only
  // exists when a downstream consumer requests it. The query edge of a
  // combined delta writer is a physical dependency of that realization.
  function schedule(output,nodes,roots=[]){
    const live=new Set([...roots,...program.successors.map(s=>s.step),...selections]);
    if(output)live.add(executable.length-1);
    for(const [i,e] of executable.entries()){
      // An external ordinal must be checked even in a stateless composition.
      if(e.selection?.input!==undefined)live.add(i);
    }
    for(const i of live)for(const j of edges(nodes[i]))live.add(j);
    const order=[],routed=new Map(),demand=[],projections=[],ends=new Map(),releases=[];
    let incoming=false;
    for(const i of sequence)if(live.has(i)){
      const e=nodes[i];
      order.push([i,e]);
      releases[i]=[];
      if(!escape.has(i))ends.set(i,i);
      for(const d of edges(e))if(ends.has(owners[d]))ends.set(owners[d],i);
      for(const ref of references(e)){
        if(ref?.input===0)incoming=true;
      }
      if(e.primitive==='dot'){
        const ordinals=e.selection?executable[e.selection.step]?.geometry?.length:1;
        if(ordinals!==undefined)projections.push({operand:resources.get(e.dependencies[0].port),ordinals});
      }
      if(e.selection?.step!==undefined){
        const key=e.selection.step;
        if(!routed.has(key))routed.set(key,[]);
        routed.get(key).push(resources.get(e.dependencies[0].port));
      }
      for(const ref of e.dependencies)if(ref.port!==undefined&&!e.selection)
        demand.push({operand:resources.get(ref.port),index:e.primitive==='dot'?0:'constant'});
    }
    for(const [i,end] of ends)releases[end].push(i);
    // A suffix stays valid only through the last consumer, including
    // aliases. Other activation calls can use its disjoint prefix.
    const overlaps=new Map();
    if(laws===nonlinearLaws)for(const [j,[i,e]] of order.entries()){
      if(e.combine!=='normalized'||!ends.has(i))continue;
      let peak=0;
      for(let k=j;order[k][0]!==ends.get(i);){
        const [,next]=order[++k];
        if(next.combine==='normalized'||next.primitive==='softmax'&&!next.geometry){
          peak=Infinity;break;
        }
        peak=Math.max(peak,scratchWords(next));
      }
      overlaps.set(i,peak);
    }
    return {incoming,order,routed,demand,projections,releases,overlaps,broadcasts:broadcasts.filter(b=>live.has(b.i))};
  }
  // Specialize only when every use is the index operand of a causal
  // view. A successor, external result or other indexed consumer retains
  // the original relation. Never infer demand from a port or label name.
  const views=new Map();
  for(const i of selectors){
    if(i===physical.length-1||selections.has(i)||program.successors.some(s=>s.step===i))continue;
    const uses=physical.flatMap((e,k)=>edges(e).includes(i)?[k]:[]);
    if(uses.length&&uses.every(k=>{
      const e=physical[k];
      return ['keys','values'].includes(e.primitive)&&e.dependencies.length===2&&
        e.dependencies[1].step===i&&e.dependencies[0].step!==i&&
        e.op.axes.at(-1)===physical[i].op.axes[0];
    }))views.set(i,uses);
  }
  const combined=physical.flatMap((e,i)=>e.covered?[i]:[]);
  function specialize(output,observe,filter){
    const nodes=physical.slice();
    const requested=i=>observe&&(!filter||filter(executable[i].label));
    for(const i of combined)if(nodes[i].covered.some(requested))nodes[i]=executable[i];
    const direct=nodes.slice();
    for(const [i,uses] of views)if(!requested(i)){
      nodes[i]={...nodes[i],compact:true};
      for(const k of uses)direct[k]={...nodes[k],dependencies:nodes[k].dependencies.slice(0,1)};
    }
    const ranked=schedule(output,nodes);
    if(direct.every((e,i)=>e===nodes[i]))return {ranked,all:ranked};
    // The successor writers remain roots. Restore an observed query
    // branch even if no unobserved computation needs its output.
    const all=schedule(output,direct,ranked.order.filter(([i])=>requested(i)).map(([i])=>i));
    return {ranked,all};
  }
  const complete=specialize(true),prefix=specialize(false);
  const observed=filter=>specialize(true,true,filter);
  function evaluate(dot,x,last,position,activation,observe,origin,sharing,kernels,frame,history,wants,payload,plan,distances){
    const {order,releases,routed}=plan;
    const count=position+1;
    const visible=domain?domain.lengthAt(position):
      config.window?Math.min(count,config.window):count;
    const env={...config,visible};
    const size=i=>{const n=dynamic(i)?visible:config[names[i]];check(positive(n),'Unbound axis');return n;};
    const args=program.inputs.map((a,i)=>{
      if(!i)return x;
      if(a.kind==='index')return origin;
      if(last)return last.next.get(i);
      if(recurrent.has(i)||sequences.has(i))return null;
      const init=config.initial[i];
      return init===null?null:new Float32Array(init);
    });
    const values=[],routes=[],leases=[];
    const resolve=ref=>{
      if(ref.step!==undefined)return values[ref.step];
      if(ref.input!==undefined)return args[ref.input];
      return dot.constant(resources.get(ref.port));
    };
    let borrowed;
    try{
      for(const [i,e] of order){
        const {op,primitive,attrs,dependencies,selection,state,label}=e;
        const {shape,length,incidence}=e.geometry??geometry(e,size);
        const inputs=dependencies.map((r,j)=>j===0&&['dot','lookup'].includes(primitive)?
          resources.get(r.port):resolve(r));
        const loan=plan.overlaps.has(i)&&kernels.lend(inputs[1],length,plan.overlaps.get(i));
        if(loan)borrowed=loan;
        const target=loan?loan.data:!escape.has(i)&&workspace.has(primitive)?dot.take(length):undefined;
        let result;
        if(e.query){
          const update=(frame??kernels).advance(inputs,resolve(state[0]),resolve(e.query),env);
          result=update.state;
          values[e.readout]=update.output;
        }else if(e.projected){
          result=values[i];
        }else if(e.combine==='normalized'){
          result=dot.attend(inputs,target??new Float32Array(length),kernels);
        }else if(e.combine==='hyper'){
          result=kernels.hyper(inputs[0],inputs[1],env[attrs.by],target??new Float32Array(length));
        }else if(e.combine==='gateProduct'){
          result=rows.gateProduct(length,inputs[0],0,inputs[1],0,target??new Float32Array(length),0);
        }else result=primitives[primitive]({dot,domain,compact:e.compact,plane:e.plane,nextPlane:e.plane&&distances.get(i),profile:contraction,kernels,history,relation:e.relation,inputs,incidence,attrs,config:env,op,size,shape,length,position,target,demand:sharing.get(i),
          selection:selection&&resolve(selection),prior:state.length?resolve(state[0]):undefined});
        if(e.compact)leases.push(result.lease);
        if(e.anchor)payload.hold(result);
        if(primitive==='shift'){
          if(observe&&wants(label))observe(label,historyView(result));
        }else if(e.query&&frame){
          // Exact projection has already checked every successor coefficient.
          if(observe&&wants(label))observe(label,stateView(result).slice());
        }else if(ArrayBuffer.isView(result)){
          check((op.kind==='state'||result.length===length)&&result.every(Number.isFinite),'Invalid result '+label);
          if(observe&&wants(label))observe(label,result.slice());
        }
        dot.join();
        if(selections.has(i)){
          const ids=Array.from(result);
          routes.push([op.key,ids]);
          if(routed.has(i))dot.disclose(routed.get(i).flatMap(operand=>ids.map(index=>({operand,index}))),false);
        }
        values[i]=result;
        for(const free of releases[i]){
          if(borrowed&&values[free]===borrowed.data){borrowed.release();borrowed=undefined;}
          else dot.give(values[free]);
        }
      }
    }finally{borrowed?.release();}
    for(const lease of leases)dot.give(lease);
    const next=new Map(program.successors.map(({input,step})=>[input,values[step]]));
    for(const item of next.values())if(observe&&item?.key){
      if(wants('state.key'))observe('state.key',item.key.slice());
      if(wants('state.value'))observe('state.value',item.value.slice());
    }
    const key=identity({binding,position,predecessor:last?.key??null,activation,routes});
    return {key,next,routes,output:values[executable.length-1]};
  }
  const stage=Object.freeze({binding,requirements,eligible,
    probe:(dot,observe,signal,kernels)=>compose([stage]).probe(dot,observe,signal,kernels),
    session:(candidate,verify,observe,signal)=>compose([stage]).session(candidate,verify,observe,signal)});
  const contraction=executable.some(e=>e.primitive==='dot')?description.contraction:null;
  stages.set(stage,{binding,laws,needsLaws,sequences,recurrent,managed,activationWords,slots:program.successors.map(s=>s.input),contraction,firstRanked:views.size?domain.firstRanked:undefined,complete,prefix,observed,external,operations:new Set(program.plan.map(op=>op.key)),evaluate,inputShape,outputShape,input:program.inputs[0],root:program.plan.at(-1)});
  return stage;
}

const workspace=new Set(['conv','tanh','renormalize','dot','silu','swiglu','divide','add','mul','sigmoid','double','softplus','scale','rms','l2','sum','wideSum','onlineMean','scaledDot',
  'reduceWeighted','softmax','rotary','spectrum']);
const stages=new WeakMap(),programs=new WeakMap();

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
  // Positions with the same set of rankable relations share a schedule.
  // A restored or branched cursor may enter any interval directly.
  const boundariesAt=[...new Set(plans.flatMap(p=>p.firstRanked?[p.firstRanked]:[]))].sort((a,b)=>a-b);
  function regime(position){
    let lo=0,hi=boundariesAt.length;
    while(lo<hi){
      const mid=Math.floor((hi+lo)/2);
      if(position<boundariesAt[mid])hi=mid;else lo=mid+1;
    }
    return lo;
  }
  function orderAt(position,variants,sliced){
    const schedule=[];
    let output=!sliced;
    for(let i=plans.length-1;i>=0;i--){
      const p=plans[i],variant=output?variants[i]:p.prefix;
      schedule[i]=position<p.firstRanked?variant.all:variant.ranked;
      output=!sliced||schedule[i].incoming;
    }
    return schedule;
  }
  const countOps=order=>order.reduce((n,p)=>n+p.order.length,0);
  const countProducts=order=>order.reduce((n,p)=>p.projections.reduce((t,r)=>t+r.ordinals,n),0);
  const sizes=plans.flatMap(p=>[...p.recurrent.values()]);
  const usesHistory=plans.some(p=>p.sequences.size);
  const domain=plans[0].input.kind=== 'index'?Uint32Array:Float32Array;
  const domains=[...new Set(plans.map(p=>p.contraction).filter(p=>p!==null))].sort();
  const needsLaws=plans.some(p=>p.needsLaws);
  const laws=plans.find(p=>p.needsLaws)?.laws;
  check(plans.every(p=>!p.needsLaws||p.laws===laws),'Conflicting activation contracts');
  function probe(dot,observe,signal,kernels){return execute(dot,observe,signal,false,kernels);}
  function execute(dot,observe,signal,verified,kernels,owner){
    check(needsLaws?isActivationGraph(kernels)&&kernels.laws===laws:kernels===undefined,'Incompatible activation profile');
    const capabilities=new Set(Array.isArray(dot.contraction)?dot.contraction:[dot.contraction]);
    check(domains.every(domain=>capabilities.has(domain)),
      'Incompatible contraction profile');
    check(planners.has(dot),'Unknown row provider');
    if(needsLaws)dot.reserve(kernels.reserve(plans.reduce((n,p)=>Math.max(n,p.activationWords),0)));
    const beginHistory=usesHistory?histories.get(dot).frame:undefined;
    const wants=observe?.wants??(()=>true);
    const filter=filters.has(observe)?wants:undefined;
    const complete=plans.map(p=>p.complete);
    const selected=observe?plans.map(p=>p.observed(filter)):complete;
    const map=mappings.get(dot);
    const schedules=new Map();
    const expected=countProducts(selected.map(p=>p.ranked));
    const expectedPrefix=countProducts(orderAt(Infinity,complete,true));
    function resolveSchedule(position,sliced){
      const key=regime(position)*2+Number(sliced);
      if(schedules.has(key))return schedules.get(key);
      const schedule=orderAt(position,sliced?complete:selected,sliced);
      const plan={schedule,planes:planePlan(schedule),
        shares:schedule.map(p=>planners.get(dot)(p.broadcasts)),
        demand:schedule.flatMap(p=>p.demand),
        map:map.compile(schedule.flatMap(p=>p.projections)),
        omitted:sliced?countOps(orderAt(position,complete,false))-countOps(schedule):0,
        elided:(sliced?expectedPrefix:expected)-countProducts(schedule)};
      schedules.set(key,plan);
      return plan;
    }
    let prefixPositions=0,undemanded=0,elidedProducts=0;
    let states=new WeakMap(),roots=new Map(),busy=false,closed=false,hits=0;
    const payloads=payloadProviders.get(dot);
    const archive=continuation(binding,plans.map(p=>p.slots),verified,payloads);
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
    // Handles, including histories with equivalent successors, share a
    // frame until the last owning handle is released or becomes unreachable.
    const tickets=new Set();
    function retire(ticket){
      if(tickets.delete(ticket)){
        ticket.frame?.release();
        ticket.history?.release();
        ticket.payload.release();
      }
    }
    const finalizer=new FinalizationRegistry(retire);
    let finalStats;
    function detach(){
      if(owner?.leased)finalStats=run.stats();
      if(owner)owner.detach(run);
      else dot.close();
    }
    function begin(){
      owner?.enter();
      busy=true;
    }
    function finish(){
      busy=false;
      owner?.leave();
      if(closed)detach();
    }
    function close(){
      if(closed)return;
      signal?.removeEventListener('abort',close);
      closed=true;
      for(const ticket of tickets)retire(ticket);
      states=new WeakMap();
      roots.clear();shared.clear();restored=new WeakMap();
      if(!busy)detach();
    }
    if(signal){
      check(!signal.aborted,'Revoked authorization');
      signal.addEventListener('abort',close,{once:true});
    }
    function own(successor,frame,history,payload){
      frame?.retain();history?.retain();payload.retain();
      const ticket={frame,history,payload};
      tickets.add(ticket);
      finalizer.register(successor,ticket,ticket);
      return ticket;
    }
    function publish(layers,output,input,position,previous,prior,frame,history,payload,internal=false){
      const predecessor=previous?.key??null;
      const key=layers.length===1?layers[0].key:identity({binding,position,
        predecessor,steps:layers.map(s=>s.key)});
      const successor=Object.freeze({key,position});
      const ticket=own(successor,frame,history,payload);
      states.set(successor,{ticket,layers,children:new Map(),output,input,predecessor,parents:prior?.layers.map(s=>s.key)??null,access:prior?.access,permitted:prior?.permitted});
      // An internal frame is never a realization of a requested output.
      if(internal)return {successor,internal:true};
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
    function step(x,previous,internal=false,owned=false){
      check(!closed&&!busy,'Inactive or occupied graph');
      check(x instanceof domain&&x.length===product(plans[0].inputShape)&&x.every(Number.isFinite),
        'Invalid activation');
      const prior=previous===undefined?null:states.get(previous);
      check(previous===undefined||prior,'Unbound predecessor');
      const position=previous?previous.position+1:0;
      check(Number.isSafeInteger(position),'Invalid position');
      const index=prior?.children??roots;
      let value=owned?x:x.slice(),activation=hash(value);
      const origin=value,input=activation,hit=index.get(input)?.deref();
      if(prior?.access)exclusive(prior.access);
      if(hit&&states.has(hit)){
        ++hits;
        return internal?{successor:hit}:{successor:hit,output:states.get(hit).output.slice()};
      }
      const equal=prior?.shared?.get(input)?.deref();
      if(equal&&states.has(equal)){
        const other=states.get(equal);
        if(other.access)exclusive(other.access);
        const layers=derive(other.layers,prior,position,input);
        ++equivalentHits;
        return publish(layers,other.output,input,position,previous,prior,other.ticket.frame,other.ticket.history,other.ticket.payload,internal);
      }
      begin();
      const history=beginHistory?.(),payload=payloads.frame();
      let frame;
      try{
        if(sizes.length)frame=beginFrame(kernels,sizes,dot.reserve);
        if(!prior)dot.cut?.();
        const sliced=internal&&(!observe||boundaries.has(observe));
        const {schedule,shares,demand,map,planes,omitted,elided}=resolveSchedule(position,sliced);
        dot.disclose(demand);
        map();
        const layers=[];
        for(const [i,p] of plans.entries()){
          const incoming=p.external.length?identity({activation,input}):activation;
          const step=p.evaluate(dot,value,prior?.layers[i],position,incoming,
            !sliced&&observe&&((label,row)=>observe(label,row,i)),origin,shares[i],p.needsLaws?kernels:undefined,frame,history,wants,payload,schedule[i],planes[i]);
          check(!closed,'Revoked authorization');
          layers.push({key:step.key,next:step.next,routes:step.routes});
          value=step.output;
          activation=identity({execution:step.key,result:p.root.key});
        }
        prior?.access?.();
        if(!internal)payload.hold(value);
        const result=publish(layers,internal?undefined:value,input,position,previous,prior,frame,history,payload,internal);
        elidedProducts+=elided;
        if(sliced){prefixPositions++;undemanded+=omitted;}
        return result;
      }finally{
        try{payload.release();frame?.release();history?.release();dot.end();}
        finally{finish();}
      }
    }
    // A prefill is one application demand. Only the last result escapes.
    // A prior branch or live cache hit may already belong to another caller.
    function run(x,previous){return step(x,previous);}
    run.prefill=(inputs,previous)=>{
      let result,pending;
      function discard(){
        if(!closed&&result?.internal)run.release(result.successor);
      }
      function advance(input,internal){
        const next=step(input,result?.successor??previous,internal,true);
        discard();
        result=next;
      }
      try{
        for(const input of inputs){
          // Own the lookahead. An iterator may reuse its typed array.
          check(input instanceof domain&&input.length===product(plans[0].inputShape)&&
            input.every(Number.isFinite),'Invalid activation');
          const copy=input.slice();
          if(pending)advance(pending,true);
          pending=copy;
        }
        check(pending,'Empty activation sequence');
        advance(pending,false);
        return result;
      }finally{discard();}
    };
    run.close=close;
    run.release=handle=>exclusive(()=>{
      const state=states.get(handle);
      check(state,'Unbound predecessor');
      states.delete(handle);
      if(state.ticket){
        finalizer.unregister(state.ticket);
        retire(state.ticket);
      }
    });
    function exclusive(action){
      check(!closed&&!busy,'Inactive or occupied graph');
      begin();
      try{return action();}finally{finish();}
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
      if(existing&&states.has(existing)){
        const state=states.get(existing);
        state.access();
        ++hits;
        return {successor:existing,output:state.output.slice(),resident:true};
      }
      let frame;
      const history=beginHistory?.(),payload=payloads.frame();
      function realize(i,slot,data){
        const relation=plans[i].sequences.get(slot);
        return relation?history.restore(relation,data):data;
      }
      function place(edges,capacity){
        const extents=new Map();
        let required=0;
        for(const [i,row] of edges.entries()){
          const slots=plans[i].recurrent;
          for(const [slot,[type,id,n]] of row)if(slots.has(slot)){
            const words=slots.get(slot);
            check(type==='f32'&&n===words*Float32Array.BYTES_PER_ELEMENT&&isLabel(6,id)&&
              (!extents.has(id)||extents.get(id)===words),'Invalid recurrent extent');
            if(!extents.has(id))required+=n;
            extents.set(id,words);
          }
        }
        check(required<=capacity,'Insufficient continuation capacity');
        frame=beginFrame(kernels,[...extents.values()],dot.reserve);
        const targets=new Map([...extents.keys()].map(id=>[id,frame.importState()]));
        return {targets,uses:(i,slot)=>plans[i].recurrent.has(slot)};
      }
      try{
        const state=archive.restore(lease,active,address,sizes.length?place:undefined,history?realize:undefined,{
          managed:(i,slot)=>plans[i].managed(slot),ingress:payload.ingress
        });
        for(const [i,{next}] of state.layers.entries()){
          for(const [slot,value] of next)if(plans[i].managed(slot))payload.hold(value);
        }
        payload.hold(state.output);
        state.access();
        const {key,position,output,equivalent,costs}=state;
        check(ArrayBuffer.isView(output)&&output.length===product(plans.at(-1).outputShape),
          'Invalid continuation output');
        const expected=derive(state.layers,predecessors(state),position,state.input);
        check(expected.every((layer,i)=>layer.key===state.layers[i].key),'Invalid continuation lineage');
        const successor=Object.freeze({key,position});
        state.children=new Map();
        state.ticket=own(successor,frame,history,payload);
        states.set(successor,state);
        remember(byRoot,address,successor);
        share(state,lease.scope,equivalent);
        restores++;
        return {successor,output:output.slice(),equivalent,payload:state.payload,costs,resident:false};
      }finally{payload.release();frame?.release();history?.release();}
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
          options.push({subject,schedule,capacity,enabled:()=>!state.permitted||state.permitted(),use:()=>{
            if(state.access)exclusive(state.access);
            ++hits;
            return {successor:handle,output:state.output.slice()};
          }});
        }else if(lease){
          const request=Object.freeze({binding,scope:lease.scope,verified,action:'restore',subject:address});
          options.push({subject,schedule,capacity:lease.capacity,
            enabled:()=>!lease.signal.aborted&&lease.authorize(request)===true&&
              lease.authorize(Object.freeze({...request,action:'consume'}))===true&&!lease.signal.aborted,
            use:()=>run.restore(address,lease)});
        }else if(activation instanceof domain){
          options.push({subject,schedule,capacity,
            enabled:()=>{
              if(previous===undefined)return true;
              const state=states.get(previous);
              return !!state&&(!state.permitted||state.permitted());
            },
            use:()=>run(activation,previous)});
        }
      }
      const {offer,costs}=exclusive(()=>selectRealization(subject,options));
      const result=offer.use();
      check(result.successor.key===subject,'Unexpected causal result');
      return {...result,schedule:costs};
    };
    run.stats=()=>finalStats??({...dot.stats(),hits,restores,equivalentHits,prefixPositions,undemanded,elidedProducts,...(kernels?{activation:kernels.stats()}:{})});
    run.address=(handle,stage,operation)=>{
      active();
      const edge=states.get(handle)?.layers[stage],plan=plans[stage];
      check(edge&&plan.operations.has(operation),'Unknown computation');
      states.get(handle).access?.();
      return identity({execution:edge.key,result:operation});
    };
    return Object.freeze(run);
  }
  const descriptor=Object.freeze({binding,requirements,occurrences:chain.reduce((n,p)=>n+p.requirements.length,0),domains,laws:needsLaws?laws:undefined,
    scratch:plans.reduce((n,p)=>Math.max(n,p.activationWords),0),execute});
  function session(candidate,verify,observe,signal){
    const contract=obligations([descriptor],binding);
    const grant=contract.admit(candidate,verify,signal);
    const {dot,kernels}=instantiate(contract,grant);
    try{return execute(dot,observe,signal,true,kernels);}
    catch(error){dot.close();throw error;}
  }
  const program=Object.freeze({binding,requirements,probe,session});
  programs.set(program,descriptor);
  return program;
}

function projectionGuest(contract,module,capacity){
  const projection=new WebAssembly.Module(module);
  check(!WebAssembly.Module.imports(projection).length,'Unexpected projection dependency');
  return contractRows(new WebAssembly.Instance(projection).exports,capacity,contract.profile);
}
function instantiate(contract,{module,activation,capacity},existing){
  const kernels=contract.laws?activationGraph(activation,capacity,contract.laws):undefined;
  const dot=existing??projectionGuest(contract,module,capacity);
  try{
    if(existing)rowGrants.get(dot).lend(capacity);
    if(kernels)dot.reserve(kernels.reserve(contract.scratch));
    return {dot,kernels};
  }catch(error){if(!existing)dot.close();throw error;}
}

// An execution grant owns the callable instance. The storage grant owns
// the mapping and representation coordinates. A different admitted image
// can borrow the latter without acquiring any previous execution authority.
function projectionResidence(contract,{scope,capacity,signal,authorize}){
  check(typeof scope==='string'&&scope&&positive(capacity)&&signal instanceof AbortSignal&&
    !signal.aborted&&typeof authorize==='function','Invalid projection lease');
  let dot,arena,views,coordinate,occupied=false,opens=0,program,linkedMicros=0,privateBytes=0;
  function discard(){
    if(!occupied&&dot){dot.close();dot=arena=undefined;}
  }
  signal.addEventListener('abort',discard,{once:true});
  function describe(digest,verified){
    const proof=operandProofs.images[digest];
    // Unlinked guests have private linear memory and cannot share addresses
    // with any different executable.
    // The address space can outlive the set of consumable codecs. A view
    // is resolved per tensor using its precise format key at each grant.
    const layout=proof?{addressing:'wasm32 little endian',prefix:proof.prefix,
      ...(proof.prepared?{prepared:proof.prepared}:{})}:{program:digest};
    const id=identity({scope,verified,subject:contract.subject,profile:contract.profile,...layout});
    return {proof,id};
  }
  function compatible(bytes,verified){
    return !coordinate||describe(kappa(bytes),verified).id===coordinate;
  }
  function acquire(grant,verified,lifetime){
    const digest=kappa(grant.module);
    const {id,proof}=describe(digest,verified);
    const prefix=proof?.prefix??0;
    check(!occupied&&(!coordinate||coordinate===id)&&grant.capacity<=capacity&&grant.capacity>prefix,
      'Incompatible projection residence');
    occupied=true;
    try{
      const permit=Object.freeze({scope,verified,subject:contract.subject,projection:id,
        provider:grant.provider,authority:grant.authority,capacity:grant.capacity,
        ...(proof?{program:digest,representation:proof.format,...(proof.prepared?{prepared:proof.prepared}:{}),evidence:proof.evidence,image:proof.image}:{})});
      check(authorize(permit)===true&&!signal.aborted&&!lifetime.aborted,'Unauthorized projection residence');
      if(proof){
        const begin=performance.now();
        const layout=proof.prepared&&operandProofs.layouts[proof.prepared];
        check(!proof.prepared||layout&&identity(layout)===proof.prepared,'Invalid signed view proof');
        arena??=operandArena(prefix,proof.prepared);
        arena.activate(grant.module,proof);
        views=operandProofs.views[proof.format];
        check(views&&identity(views)===proof.format,'Unknown representation proof');
        if(layout)for(const [tag,view] of Object.entries(layout)){
          check(views[tag]?.key===view.source&&arena.api.rank_stride(+tag,view.lanes)===view.stride,
            'Incompatible signed coefficient layout');
        }
        if(!dot)dot=contractRows(arena.api,capacity-prefix,contract.profile,()=>views);
        linkedMicros+=Math.ceil((performance.now()-begin)*1000);
      }else if(!dot)dot=projectionGuest(contract,grant.module,capacity);
      const result=instantiate(contract,{...grant,capacity:grant.capacity-prefix},dot);
      rowGrants.get(dot).bind(digest);
      coordinate=id;
      program=digest;
      privateBytes=prefix;
      opens++;
      return result;
    }catch(error){
      occupied=false;
      arena?.park();
      if(signal.aborted||!coordinate){discard();arena=undefined;}
      throw error;
    }
  }
  function release(){
    try{rowGrants.get(dot).park();}
    catch(error){occupied=false;discard();throw error;}
    finally{arena?.park();}
    occupied=false;
    if(signal.aborted)discard();
  }
  const stats=()=>({coordinate,occupied,opens,live:dot?.stats().poolLiveBytes??0,
    resident:dot?.stats().mapping.resident??0,program,linkedMicros,privateBytes,
    attached:arena?.active()??!!dot});
  return {acquire,release,stats,signal,compatible};
}

// Compile the union before a single guest is instantiated. Graph object
// identity protects bound readers. Admission of one view never substitutes
// another object merely because its public binding string compares equal.
export function executionFamily(graphs,lease){
  const members=new Map();
  for(const graph of graphs){
    const program=stages.has(graph)?compose([graph]):graph;
    const descriptor=programs.get(program);
    check(descriptor,'Unknown execution graph');
    members.set(graph,descriptor);
  }
  check(members.size,'Missing execution graph');
  const contract=obligations([...members.values()]);
  const {bindings,subject,describe,count,distinct,requirements}=contract;
  const residence=lease?projectionResidence(contract,lease):undefined;
  function realize(grant,signal,verified){
    check(signal instanceof AbortSignal&&!signal.aborted,'Revoked authorization');
    if(residence)signal=AbortSignal.any([signal,residence.signal]);
    check(!signal.aborted,'Revoked projection lease');
    let {dot,kernels}=residence?residence.acquire(grant,verified,signal):instantiate(contract,grant);
    const clients=new Set();
    let occupied=false,closed=false,disposed=false,finished;
    function drain(){
      if(closed&&!clients.size&&!disposed){
        disposed=true;
        if(residence){
          residence.release();
          finished=stats();
          dot=kernels=undefined;
        }else dot.close();
      }
    }
    const owner={
      leased:!!residence,
      enter(){check(!occupied&&!closed,'Inactive or occupied provider');occupied=true;},
      leave(){occupied=false;},
      detach(run){clients.delete(run);drain();}
    };
    function close(){
      if(closed)return;
      closed=true;
      signal.removeEventListener('abort',close);
      for(const run of clients)run.close();
      drain();
    }
    signal.addEventListener('abort',close,{once:true});
    function start(graph,observe,lease){
      check(!closed&&!occupied&&members.has(graph),'Inactive, occupied or unbound provider');
      check(lease===undefined||lease instanceof AbortSignal&&!lease.aborted,'Revoked authorization');
      const p=members.get(graph);
      const run=p.execute(dot,observe,lease,verified,p.laws?kernels:undefined,owner);
      clients.add(run);
      return run;
    }
    const stats=()=>finished??({clients:clients.size,rows:dot.stats(),ops:kernels?.stats()});
    return Object.freeze({start,close,stats,subject,provider:grant.provider,authority:grant.authority,costs:grant.costs});
  }
  return Object.freeze({bindings,subject,describe,count,distinct,requirements,residence:residence?.stats,compatible:residence?.compatible,
    session:(candidate,verify,signal)=>realize(contract.admit(candidate,verify,signal),signal,true),
    select:(candidates,verify,price,signal)=>realize(contract.select(candidates,verify,price,signal),signal,true),
    compare:(candidate,verify,signal)=>realize(contract.admit(candidate,verify,signal),signal,false)});
}
