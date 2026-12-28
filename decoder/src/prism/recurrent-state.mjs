// Recurrent results live in the guest which produces them. Only an opaque
// identity escapes a call. Growth can invalidate a typed array, never an
// extent. Resolve a fresh view at the point of observation or serialization.
import {residency} from './residency.mjs';
const providers=new WeakMap(),addresses=new WeakMap();
const word=Float32Array.BYTES_PER_ELEMENT,page=2**16;
const check=ok=>{if(!ok)throw Error('Invalid recurrent extent');};
const valid=n=>Number.isSafeInteger(n)&&n>0;
export const stateView=value=>addresses.get(value)?.view()??value;
export const beginFrame=(graph,sizes,account)=>providers.get(graph).begin(sizes,account);

export function residentState(api,start,capacity,stats){
  const {memory}=api,slots=new Map();
  // Apply the same provider placement contract as the encoded weight
  // graph. The mapped domain ends at the guest ABI or physical grant.
  // Virtual addresses are reserved here. Only demanded pages grow memory.
  const limit=Math.min(Math.floor(capacity/page)*page,2**32);
  let scratch=0,pool,imports=0,direct=0,initialized=0,live=0,peak=0;
  function reserve(words){
    check(valid(words));
    if(words<=scratch)return;
    // A bound graph reserves its maximum scratch demand before any frame.
    check(!slots.size);
    scratch=words;
    pool=undefined;
  }
  function allocate(length){
    check(valid(length));
    const first=start+word*scratch;
    const available=limit-first;
    if(length*word>available-live)throw Error('Insufficient recurrent capacity');
    if(!pool){
      pool=residency(available);
      pool.map(first,available,()=>new Uint8Array(memory.buffer));
    }
    const ptr=pool.acquire(length*word);
    const at=(ptr-start)/word;
    const block={at,length,ptr};
    try{
      block.offer=pool.claim(length*word,()=>({restore:null,write:null}),
        ()=>{throw Error('Live recurrent state');},ptr,true);
    }catch(error){pool.vacate(ptr);throw error;}
    slots.set(at,block);
    live+=length*word;
    peak=Math.max(peak,live);
    return block;
  }
  function begin(sizes,account){
    const blocks=[];
    let index=0,refs=1;
    function release(){
      check(refs>0);
      if(--refs)return;
      for(const block of blocks){
        check(slots.get(block.at)===block);
        slots.delete(block.at);
        pool.unpin(block.offer);
        pool.vacate(block.ptr);
        pool.release(block.offer);
        live-=block.length*word;
      }

    }
    try{
      for(const n of sizes)blocks.push(allocate(n));
      const end=blocks.reduce((high,b)=>Math.max(high,
        Math.ceil((b.ptr+b.length*word)/page)*page),memory.buffer.byteLength);
      account(Math.max(end,memory.buffer.byteLength));
      if(end>memory.buffer.byteLength)memory.grow((end-memory.buffer.byteLength)/page);
    }catch(error){release();throw error;}
    function advance([key,value,g,b],prior,query,{d,heads,groups}){
      const span=d*d,block=blocks[index++];
      check(refs&&block&&[d,heads,groups].every(valid)&&heads%groups===0&&
        block.length===heads*span&&value.length===heads*d&&key.length===groups*d&&
        query.length===key.length&&g.length===heads&&b.length===heads&&scratch>=span+4*d);
      const source=addresses.get(prior);
      if(source)check(source.owner===slots&&source.block.length===block.length&&
        slots.get(source.block.at)===source.block);
      else check(prior===null||prior instanceof Float32Array&&prior.length===block.length);
      const work=new Float32Array(memory.buffer,start,scratch);
      const output=new Float32Array(value.length);
      if(prior===null){
        work.fill(0,4*d,4*d+span);
        initialized+=block.length;
      }
      for(let h=0;h<heads;h++){
        const col=h%groups*d,base=h*d,row=h*span;
        work.set(key.subarray(col,col+d));
        work.set(value.subarray(base,base+d),d);
        work.set(query.subarray(col,col+d),2*d);
        stats.writtenBytes+=3*d*word;
        if(source)direct+=span;
        else if(prior!==null){
          work.set(prior.subarray(row,row+span),4*d);
          stats.writtenBytes+=span*word;
          imports+=span;
        }
        check(api.causal(d,source?source.block.at+row:4*d,block.at+row,g[h],b[h]));
        output.set(work.subarray(3*d,4*d),base);
        stats.readBytes+=d*word;
        stats.delta++;
      }
      return {state:address(block),output};
    }
    function address(block){
      const state=Object.freeze(Object.create(null));
      addresses.set(state,{block,owner:slots,view:()=>{
        check(slots.get(block.at)===block);
        return new Float32Array(memory.buffer,start+word*block.at,block.length);
      }});
      return state;
    }
    function importState(){
      const block=blocks[index++];
      check(refs&&block);
      imports+=block.length;
      stats.writtenBytes+=block.length*word;
      return address(block);
    }
    return {advance,importState,release,retain(){check(refs&&index===blocks.length);refs++;}};
  }
  return {bind(graph){providers.set(graph,{begin});},reserve,
    stats:()=>({stateBytes:live,peakStateBytes:peak,residentInputBytes:direct*word,
      importedStateBytes:imports*word,zeroStateBytes:initialized*word})};
}
