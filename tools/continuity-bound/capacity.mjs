// An equal-width interval class needs exactly its maximum simultaneous
// multiplicity. Charge every live view through its final gather, before
// returning its physical grant. Independently retain non-expert claims.
import assert from 'node:assert/strict';
import {close} from '../../prism/obligations/final-use.mjs';

export function capacity(events){
  const expert=new Set();
  const requests=events.filter(r=>r.role==='expert');
  const {groups,counts,sizes}=close(requests);
  for(const r of requests)for(const id of r.claims)expert.add(id);
  for(const r of events)for(const [op,id,x] of r.trace)if(op==='writer'){
    assert(expert.has(id));expert.add(x);
  }
  const slots=new Map(),live=new Set(),other=new Map();
  let demand=0,visits=0,index=0,peak=0,used=0;
  function change(width,n){
    assert(Number.isSafeInteger(width)&&width>0);
    if(!slots.has(width))slots.set(width,{width,count:0,peak:0});
    const r=slots.get(width);
    r.count+=n;
    assert(r.count>=0);
    r.peak=Math.max(r.peak,r.count);
    used+=width*n;
    peak=Math.max(peak,used);
  }
  for(const row of events){
    for(const [op,id,size] of row.trace){
      if(expert.has(id))continue;
      if(op==='claim'){
        assert(!other.has(id));
        change(size,1);
        other.set(id,size);
      }else if(op==='end'){
        change(other.get(id),-1);
        other.delete(id);
      }
    }
    if(row.role!=='expert')continue;
    const current=groups[index++];
    for(const i of current){
      visits++;
      demand+=sizes[i];
      if(!live.has(i)){change(sizes[i],1);live.add(i);}
    }
    for(const i of current)if(!--counts[i]){
      assert(live.delete(i));
      change(sizes[i],-1);
    }
  }
  assert(!live.size&&counts.every(n=>!n));
  const classes=[...slots.values()].map(({width,peak})=>({width,slots:peak})).sort((a,b)=>a.width-b.width);
  const reserved=classes.reduce((s,c)=>s+c.slots*c.width,0);
  assert(Number.isSafeInteger(reserved)&&peak<=reserved&&Number.isSafeInteger(demand));
  return {classes,reserved,peak,visits,demand,distinct:sizes.reduce((a,b)=>a+b,0),operands:sizes.length};
}
