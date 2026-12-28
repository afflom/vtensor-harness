import {attentionPlan} from './representation.mjs';
import {traverse} from './attention.mjs';
import {rows} from './rows.mjs';
import {ordered,wide} from './normalization.mjs';

const check=ok=>{if(!ok)throw Error('Invalid ordered attention');};
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);

// Follow the axes and producer edges. Shared or explicitly observed
// intermediate arrays remain available through the expanded schedule.
export function contraction(nodes,i,only){
  const result=nodes[i];
  if(result.primitive!=='reduceWeighted'||result.dependencies.length!==2)return;
  const [v,p]=result.dependencies,values=nodes[v.step],prob=nodes[p.step];
  if(values?.primitive!=='values'||prob?.primitive!=='softmax'||!only(p,i))return;
  const [s]=prob.dependencies,score=nodes[s.step];
  if(score?.primitive!=='scaledDot'||!only(s,p.step))return;
  const [query,k]=score.dependencies,keys=nodes[k.step];
  if(keys?.primitive!=='keys'||!same(keys.op.sources,values.op.sources))return;
  // Same mathematical sources must be realized by the same state and
  // visibility occurrences. Equal extents alone do not establish that.
  if(!keys.dependencies.every((r,j)=>r.step!==undefined&&r.step===values.dependencies[j].step))return;
  const [width,heads,visible]=keys.op.axes;
  if(keys.op.axes.length!==3||!same(values.op.axes,keys.op.axes)||
    !same(score.sources[0],[width,heads])||!same(score.op.reduction,[width])||
    !same(score.op.axes,[visible,heads])||!same(prob.op.axes,score.op.axes)||
    !same(result.op.reduction,[visible])||!same(result.op.axes,[width,heads]))return;
  return {...result,combine:'normalized',covered:[s.step,p.step],dependencies:[query,k,v]};
}

export const counters=()=>({calls:0,heads:0,scoreProducts:0,visits:0,probabilities:0,
  sharedOutputBytes:0,foldedHeads:0,peakBorrowedBytes:0,intermediateBytesAvoided:0});

// The provider lends an idle span. Only whole head rows are passed to
// the in-place normalizer. A longer row splits at its mathematical folds,
// with the available prefix shared between maximum, mass and consumption.
export function normalized([q,keys,values],y,work,normalize,exp,stats){
  const {heads,groups,d,count}=keys,groupSize=heads/groups;
  check(keys.which==='key'&&values.which==='value'&&q.length===heads*d&&y.length===q.length&&
    ['state','ids','count','window','d','heads','groups'].every(k=>keys[k]===values[k]));
  const law=exp?wide:ordered;
  const {batch,words}=attentionPlan(keys,work.length);
  const scale=Math.fround(1/Math.sqrt(d));
  const bytes=Float32Array.BYTES_PER_ELEMENT;
  stats.calls++;
  stats.heads+=heads;
  stats.probabilities+=heads*count;
  stats.intermediateBytesAvoided+=2*heads*count*bytes;
  stats.peakBorrowedBytes=Math.max(stats.peakBorrowedBytes,words*bytes);
  function score(key,h){
    check(key instanceof Float32Array&&key.length===groups*d);
    const z=rows.attention(d,q,h*d,key,Math.floor(h/groupSize)*d,scale);
    check(Number.isFinite(z));
    return z;
  }
  function consume(h,value,weight){
    check(value instanceof Float32Array&&value.length===groups*d&&Number.isFinite(weight));
    rows.weightedAccumulate(d,y,h*d,value,Math.floor(h/groupSize)*d,weight,y,h*d);
  }
  y.fill(0);
  if(batch){
    for(let start=0;start<heads;start+=batch){
      const end=Math.min(heads,start+batch);
      traverse(keys,({key},j)=>{
        for(let h=start;h<end;h++)work[(h-start)*count+j]=score(key,h);
      });
      normalize((end-start)*count,count);
      traverse(values,({value},j)=>{
        for(let h=start;h<end;h++)consume(h,value,work[(h-start)*count+j]);
      });
      stats.visits+=2*count;
    }
    stats.scoreProducts+=heads*count;
  }else{
    for(let h=0;h<heads;h++){
      let peak=-Infinity,mass=0;
      traverse(keys,({key},j)=>{
        const x=score(key,h);
        if(j<work.length)work[j]=x;
        peak=Math.max(peak,x);
      });
      traverse(keys,({key},j)=>{
        const w=law.weight(j<work.length?work[j]:score(key,h),peak,exp);
        if(j<work.length)work[j]=w;
        mass=law.add(mass,w);
      });
      check(mass>0&&Number.isFinite(mass));
      const factor=law.scale(mass);
      traverse(values,({key,value},j)=>{
        const w=j<work.length?work[j]:law.weight(score(key,h),peak,exp);
        consume(h,value,law.probability(w,factor));
      });
    }
    stats.foldedHeads+=heads;
    stats.visits+=3*heads*count;
    stats.scoreProducts+=heads*(count+2*(count-work.length));
  }
  return y;
}
