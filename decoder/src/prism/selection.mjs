// Select over existing score views or consume a one-pass indexed producer.
import {rows} from './rows.mjs';
import {indexedRank,streamedRank} from './rank-kernel.mjs';
const f=Math.fround;
const valid=n=>Number.isSafeInteger(n)&&n>0;
const check=ok=>{if(!ok)throw Error('Invalid selection relation');};
const ordinal=i=>Number.isSafeInteger(i)&&i>=0&&i===i>>>0;

export function select(output,n,enumerate,provider){
  return streamedRank(output,n,enumerate,provider,'rank');
}

export function top({inputs:[x],length}){
  return indexedRank(x,length);
}

export function argmax({inputs:[x],length}){
  check(length===1);
  return indexedRank(x,length);
}

// A pool can be excluded only once there are more complete groups
// than winners. The open suffix is always visible, even at that boundary.
export function poolDomain({pool,top,idx,idxHeads}){
  check([pool,top,idx,idxHeads].every(valid)&&top%pool===0&&
    valid(idx*idxHeads)&&valid(top+pool));
  const firstRanked=top+pool-1;
  return {firstRanked,lengthAt(position){
    check(ordinal(position));
    return position<firstRanked?position+1:top+(position+1)%pool;
  }};
}

export function selectPools({inputs:[q,pools],config,length,position,dot,compact,domain=poolDomain(config)}){
  const {pool,top,idx,idxHeads}=config;
  check(length===domain.lengthAt(position)&&q.length===idx*idxHeads);
  if(position<domain.firstRanked)return Uint32Array.from({length},(_,i)=>i);
  const winners=top/pool,scale=f(1/Math.sqrt(idx));
  const tail=length-top,whole=position+1-tail;
  // The graph leases one ordinal per surviving group. Only observers or
  // non-attention consumers require an expanded result.
  const lease=compact&&dot.take(winners);
  const answer=lease?new Uint32Array(lease.buffer,lease.byteOffset,winners):new Uint32Array(length);
  streamedRank(answer,winners,accept=>{
    let expected=whole/pool;
    for(let node=pools.done;node;node=node.previous){
      check(node.ordinal===--expected&&node.row.length===idx);
      let score=0;
      for(let h=0;h<idxHeads;h++)
        score=f(score+f(scale*Math.max(0,rows.dot(idx,q,h*idx,node.row,0))));
      accept(node.ordinal,score);
    }
    check(expected===0);
  },dot,'causal');
  if(lease)return {length,lease,at:i=>i<top?
    answer[Math.floor(i/pool)]*pool+i%pool:whole+(i-top)};
  // Only surviving pools participate in the causal order. Expand in
  // reverse so the output never overwrites a still-needed pool ordinal.
  for(let i=winners-1;i>=0;i--){
    const base=answer[i]*pool;
    for(let j=0;j<pool;j++)answer[i*pool+j]=base+j;
  }
  for(let i=0;i<tail;i++)answer[top+i]=whole+i;
  return answer;
}
