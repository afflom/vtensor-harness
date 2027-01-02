import {lifetime} from './incidence.mjs';

// A closed trace only. Each coordinate owns one immutable representation
// from its first through its last included event, inclusive. This does not
// grant retention, co-residency or permission to disclose a future event.
export function liveSupport(groups,bytes){
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  const spans=new Map(),edges=[];
  for(const group of groups){
    const at=edges.length;
    edges.push(0);
    for(const id of group){
      if(!spans.has(id)){
        const width=bytes(id);
        if(!valid(width)||!width)throw Error('Unbound live extent');
        spans.set(id,{first:at,width,last:at});
      }
      spans.get(id).last=at;
    }
  }
  if(!spans.size)throw Error('Empty support');
  const count=edges.length;
  edges.push(0);
  let distinctBytes=0;
  for(const {first,last,width} of spans.values()){
    distinctBytes+=width;
    if(!valid(distinctBytes))throw Error('Inexact live extent sum');
    edges[first]+=width;
    edges[last+1]-=width;
  }
  let live=0,peak=0,when;
  for(const [at,change] of edges.entries()){
    live+=change;
    if(!valid(live))throw Error('Invalid live extent sum');
    if(live>peak){peak=live;when=at;}
  }
  const {key,charge}=lifetime();
  let overlapping=0,held=0;
  for(const {first,last,width} of spans.values()){
    const n=charge(0,width,first,last,when);
    overlapping+=Number(n>0);
    held+=n;
  }
  if(held!==peak||live)throw Error('Inconsistent lifetime proof');
  return {key,groups:count,distinct:spans.size,distinctBytes,peak,when,overlapping};
}
