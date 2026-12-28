// A view retains the causal root and the selection relation, never an
// array of physical row addresses. A grouped head is a logical consumer.
import {rows} from './rows.mjs';

const positive=x=>Number.isSafeInteger(x)&&x>0;
const check=ok=>{if(!ok)throw Error('Invalid causal attention relation');};
export function visible({inputs:[state,ids],config:{groups,heads,d,visible:count,window}},which){
  check(positive(d)&&positive(count)&&positive(groups)&&positive(heads)&&heads%groups===0&&
    positive(state.span)&&positive(state.position+1)&&count<=state.position+1&&
    (!window||positive(window)&&count<=window)&&(!ids||ids.length===count)&&
    (which==='key'||which==='value'));
  return {state,ids,count,window,d,heads,groups,which};
}

// Descend the union of the selected paths. Within a wrapped window, visit
// the suffix of the old cycle before the prefix of the current cycle.
// Increasing absolute positions are part of the numerical contract.
export function traverse(view,visit){
  const {state,ids,count,window}=view;
  const first=state.position+1-count;
  const earliest=window?Math.max(0,state.position+1-window):0;
  let stop=Infinity,index=0,next=ids?ids.at(0):first;
  check(Number.isSafeInteger(next)&&next>=earliest);
  function walk(node,base,n){
    if(index===count||next>=stop||next>=base+n)return;
    check(node&&next>=base);
    if(n===1){
      check(node.position===next&&next<=state.position);
      visit(node,index);
      const last=next;
      if(++index<count){
        next=ids?ids.at(index):first+index;
        check(Number.isSafeInteger(next)&&next>last);
      }
      return;
    }
    const half=n/2;
    check(positive(half));
    if(next<base+half)walk(node.left,base,half);
    if(index<count&&next<base+n)walk(node.right,base+half,half);
  }
  const base=window?Math.floor(next/window)*window:0;
  if(window)stop=base+window;
  walk(state.tree,base,state.span);
  if(index<count&&window){
    stop+=window;
    walk(state.tree,base+window,state.span);
  }
  check(index===count);
}

// One pass for each actual consumer of a binary32 view. Query scores and
// normalized probabilities are separate dependencies in this arithmetic.
export function scores({inputs:[q,keys],length,target}){
  const {heads,groups,d,count,which}=keys,groupSize=heads/groups;
  check(which==='key'&&length===heads*count&&q.length===d*heads);
  const scale=Math.fround(1/Math.sqrt(d));
  const y=target??new Float32Array(length);
  traverse(keys,({key},j)=>{
    check(key instanceof Float32Array&&key.length===groups*d);
    for(let g=0,h=0;g<groups;g++)for(let k=0;k<groupSize;k++,h++)
      y[h*count+j]=rows.attention(d,q,h*d,key,g*d,scale);
  });
  return y;
}
export function weighted(view,probabilities,y){
  const {heads,groups,d,count,which}=view,groupSize=heads/groups;
  check(which==='value'&&probabilities.length===heads*count&&y.length===d*heads);
  y.fill(0);
  traverse(view,({value},j)=>{
    check(value instanceof Float32Array&&value.length===groups*d);
    for(let g=0,h=0;g<groups;g++)for(let k=0;k<groupSize;k++,h++)
      rows.weightedAccumulate(d,y,h*d,value,g*d,probabilities[h*count+j],y,h*d);
  });
  return y;
}

// The two half views have the same authorized root and visibility. Widen
// a group once, use it immediately for all consumers, then reuse its space.
// No key or value is copied into a per-head or per-position workspace.
export function onlineMean({inputs:[q,keys,values],length,kernels,target,dot}){
  const {heads,groups,d}=keys,groupSize=heads/groups;
  check(keys.which==='key'&&values.which==='value'&&q.length===length&&length===heads*d&&
    ['state','ids','count','window','d','heads','groups'].every(k=>keys[k]===values[k]));
  const f=Math.fround,scale=f(1/Math.sqrt(d));
  const y=target?.fill(0)??new Float32Array(length);
  const mass=heads,keyAt=mass+heads,valueAt=keyAt+d;
  const work=dot.take(valueAt+d);
  try{
    work.fill(-Infinity,0,heads);
    work.fill(0,mass,keyAt);
    traverse(keys,({key,value},j)=>{
      check(key instanceof Uint16Array&&value instanceof Uint16Array&&key.length===groups*d&&value.length===groups*d);
      for(let g=0,h=0;g<groups;g++){
        rows.widenHalf(d,key,g*d,work,keyAt);
        rows.widenHalf(d,value,g*d,work,valueAt);
        for(let k=0;k<groupSize;k++,h++){
          const start=h*d;
          const score=rows.onlineScore(d,q,start,work,keyAt,scale);
          const raised=score>work[h];
          const weight=j?kernels.pivotWeight(f(-Math.abs(work[h]-score))):0;
          if(raised)work[h]=score;
          work[mass+h]=(raised?rows.massRise:rows.massKeep)(work[mass+h],weight);
          (raised?rows.priorWeighted:rows.sampleWeighted)(d,y,start,work,valueAt,weight,y,start);
        }
      }
    });
    for(let h=0;h<heads;h++)rows.normalizeMass(d,y,h*d,f(1/work[mass+h]),y,h*d);
    return y;
  }finally{dot.give(work);}
}
