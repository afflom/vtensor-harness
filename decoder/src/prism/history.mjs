// A causal row has one owner charge even when multiple successors name it.
// A null row denotes the exact all-positive-zero initial condition. A
// contiguous view is required only by an observer or the portable wire.
import {rows} from './rows.mjs';

const states=new WeakMap();
const valid=n=>Number.isSafeInteger(n)&&n>0;
const word=Float32Array.BYTES_PER_ELEMENT;
const check=ok=>{if(!ok)throw Error('Invalid causal row domain');};

export function sequence({channels,kernel,stride,words}){
  const depth=(kernel-1)*stride;
  check([channels,kernel,stride].every(valid)&&Number.isSafeInteger(depth)&&
    Number.isSafeInteger(words)&&words===depth*channels);
  return Object.freeze({channels,kernel,stride,depth,words});
}

export function historyView(handle){
  const s=states.get(handle);
  if(!s)return;
  const out=new Float32Array(s.plan.words);
  for(const [i,cell] of s.cells.entries())if(cell){
    check(cell.refs>0);
    out.set(cell.data,i*s.plan.channels);
  }
  s.snapshot(out.byteLength);
  return out;
}

export function historyProvider(pool){
  let live=0,peak=0,created=0,reused=0,implicit=0,restored=0,snapshots=0;
  const active=new Set();
  const snapshot=n=>{snapshots+=n;};
  function remove(cell){
    if(!active.delete(cell))return;
    pool.unpin(cell.offer);
    pool.release(cell.offer);
    live-=cell.data.byteLength;
  }
  function frame(){
    let owners=1;
    const held=new Set();
    function hold(cell){
      if(cell&&!held.has(cell)){
        check(active.has(cell));
        held.add(cell);
        cell.refs++;
      }
      return cell;
    }
    function create(x){
      const offer=pool.claim(x.byteLength,()=>({restore:null,write:null}),
        ()=>{throw Error('Live causal row');});
      let data;
      try{data=x.slice();}
      catch(error){pool.unpin(offer);pool.release(offer);throw error;}
      const cell={offer,data,refs:0};
      live+=data.byteLength;peak=Math.max(peak,live);
      active.add(cell);
      return hold(cell);
    }
    function address(plan,cells){
      const handle=Object.freeze(Object.create(null));
      states.set(handle,{cells,plan,snapshot});
      return handle;
    }
    function predecessor(plan,prior){
      check(owners>0);
      if(prior===null)return;
      const record=states.get(prior);
      check(record&&record.plan===plan&&record.cells.every(c=>!c||active.has(c)));
      return record.cells;
    }
    function project(plan,prior,x,w,target){
      const cells=predecessor(plan,prior);
      const {kernel,channels,stride}=plan;
      check(x instanceof Float32Array&&x.length===channels&&w instanceof Float32Array&&
        w.length===channels*kernel);
      const y=target??new Float32Array(channels);
      check(y instanceof Float32Array&&y.length===channels);
      const taps=Array.from({length:kernel-1},(_,j)=>cells?.[j*stride]?.data??null);
      taps.push(x);
      return rows.causalDot(kernel,taps,0,w,0,channels,y,0);
    }
    function advance(plan,prior,x){
      const cells=predecessor(plan,prior),next=[];
      check(x instanceof Float32Array&&x.length===plan.channels);
      for(let j=1;j<plan.depth;j++){
        const cell=cells?.[j]??null;
        if(cell)reused+=cell.data.byteLength;
        else implicit+=x.byteLength;
        next.push(hold(cell));
      }
      if(plan.depth){
        next.push(create(x));
        created+=x.byteLength;
      }
      return address(plan,next);
    }
    function restore(plan,source){
      check(owners>0&&source instanceof Float32Array&&source.length===plan.words);
      const cells=[];
      for(let i=0;i<source.length;i+=plan.channels){
        const data=source.subarray(i,i+plan.channels);
        // A negative zero is observable in the canonical state encoding.
        cells.push(data.every(x=>Object.is(x,0))?null:create(data));
      }
      restored+=source.byteLength;
      return address(plan,cells);
    }
    function release(){
      check(owners>0);
      if(--owners)return;
      for(const cell of held)if(!--cell.refs)remove(cell);
      held.clear();
    }
    return {advance,project,restore,release,retain(){check(owners>0);owners++;}};
  }
  return {frame,get live(){return live;},close(){for(const cell of active)remove(cell);},
    stats:()=>({live,peak,created,reused,implicit,restored,snapshots})};
}
