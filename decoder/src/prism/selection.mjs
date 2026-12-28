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

export function selectPools({inputs:[q,pools],config:{pool,top,idx,idxHeads},length,position,dot}){
  check([pool,top,idx,idxHeads,length].every(valid)&&ordinal(position)&&
    top%pool===0&&q.length===idx*idxHeads);
  const count=position+1,tail=count%pool;
  check(length===Math.min(count-tail,top)+tail);
  const answer=new Uint32Array(length);
  // Before pruning is possible every position participates.
  if(length===count){
    for(let i=0;i<count;i++)answer[i]=i;
    return answer;
  }
  const winners=top/pool,scale=f(1/Math.sqrt(idx));
  streamedRank(answer,winners,accept=>{
    let expected=(count-tail)/pool;
    for(let node=pools.done;node;node=node.previous){
      check(node.ordinal===--expected&&node.row.length===idx);
      let score=0;
      for(let h=0;h<idxHeads;h++)
        score=f(score+f(scale*Math.max(0,rows.dot(idx,q,h*idx,node.row,0))));
      accept(node.ordinal,score);
    }
    check(expected===0);
  },dot,'causal');
  // Only surviving pools participate in the causal order. Expand in
  // reverse so the output never overwrites a still-needed pool ordinal.
  for(let i=winners-1;i>=0;i--){
    const base=answer[i]*pool;
    for(let j=0;j<pool;j++)answer[i*pool+j]=base+j;
  }
  for(let i=0;i<tail;i++)answer[top+i]=count-tail+i;
  return answer;
}
