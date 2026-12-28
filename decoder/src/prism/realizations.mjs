// Lower verified row operations by following value edges. Step ordinals
// identify occurrences, never a relative offset or an execution pattern.
import {contraction} from './ordered-attention.mjs';
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const valid=ok=>{if(!ok)throw Error('Unbound recurrent readout');};
export function references(e){
  return [...e.dependencies,e.selection,e.query].filter(Boolean);
}
export function dependencies(e){
  return references(e).flatMap(r=>r.step===undefined?[]:[r.step]);
}

// A key identifies a value. A particular writer occurrence determines when
// its workspace is available. Recover occurrences even for repeated keys.
export function occurrences({op,dependencies,selection,state},plan){
  let next=0;
  const occurrence=r=>{
    if(r?.step===undefined)return r;
    const step=op.deps[next++];
    if(plan[step]?.op.key!==r.key)throw Error('Inconsistent value dependency');
    return step===r.step?r:{...r,step};
  };
  const refs=dependencies.map(occurrence),index=occurrence(selection);
  if(next!==op.deps.length)throw Error('Incomplete value dependency');
  return {op,dependencies:refs,selection:index,state};
}

export function realize(nodes,successors,laws,config){
  const users=nodes.map(()=>[]);
  for(const [i,e] of nodes.entries())for(const j of dependencies(e))users[j].push(i);
  const writers=new Set(successors.map(s=>s.step));
  const only=(ref,consumer)=>ref?.step!==undefined&&!writers.has(ref.step)&&
    users[ref.step].length===1&&users[ref.step][0]===consumer;
  const chain=(i,op)=>{
    const producer=nodes[i]?.dependencies[0];
    if(only(producer,i)&&nodes[producer.step].primitive===op)return producer.step;
  };
  const pointwise=e=>e.sources.every(a=>same(a,e.op.axes));
  const physical=nodes.slice(),delay=new Set(),before=new Map();
  // Delta and its readout form one two-result operation. An independent
  // query may be defined after the state writer. In that case delay the
  // writer until the readout, retaining its input edges until then.
  if(laws)for(const [i,e] of nodes.entries()){
    if(e.primitive!=='delta')continue;
    const [j]=users[i],read=nodes[j],query=read?.dependencies[1];
    const {d,groups,heads}=config;
    valid(writers.has(i)&&users[i].length===1&&read.primitive==='readout'&&
      read.dependencies[0].step===i&&read.dependencies.length===2&&
      (query?.step!==undefined||query?.input!==undefined)&&
      read.geometry&&same(read.geometry.shape,[d,heads])&&
      e.state.length===1&&config.initial[e.state[0].input]===heads*d*d&&
      e.geometry&&e.dependencies.length===4&&groups>0);
    e.query=query;
    e.readout=j;
    read.projected=true;
    if(query.step>i){delay.add(i);before.set(j,i);}
  }
  if(laws)for(const e of nodes)if(e.primitive==='readout')valid(e.projected);
  for(const [i,e] of nodes.entries()){
    const normalized=contraction(nodes,i,only);
    if(normalized){physical[i]=normalized;continue;}
    if(!laws&&e.primitive==='mul'&&pointwise(e)){
      const side=e.dependencies.findIndex(r=>only(r,i)&&nodes[r.step].primitive==='sigmoid');
      if(side<0)continue;
      const gate=nodes[e.dependencies[side].step];
      if(!pointwise(gate))continue;
      physical[i]={...e,combine:'gateProduct',covered:[e.dependencies[side].step],
        dependencies:[gate.dependencies[0],e.dependencies[1-side]]};
    }
    if(!laws||e.primitive!=='scale')continue;
    const sum=chain(i,'sum'),view=chain(sum,'view'),product=chain(view,'mul');
    if(product===undefined)continue;
    const mul=nodes[product],[x,g]=mul.dependencies,gate=nodes[g?.step];
    const reduction=nodes[sum],split=nodes[view];
    if(!only(g,product)||gate.primitive!=='sigmoid'||!pointwise(gate)||!pointwise(mul)||
      mul.op.axes.length!==1||!gate.geometry||!split.geometry||split.geometry.shape.length!==2||
      reduction.op.reduction.length!==1||split.op.axes[1]!==reduction.op.reduction[0]||
      !same(reduction.op.axes,[split.op.axes[0]])||!pointwise(e)||
      gate.geometry.length!==split.geometry.length||e.geometry?.length!==split.geometry.shape[0])continue;
    physical[i]={...e,combine:'hyper',covered:[g.step,product,view,sum],
      dependencies:[x,gate.dependencies[0]],span:gate.geometry.length};
  }
  const order=[];
  for(const i of nodes.keys()){
    if(before.has(i))order.push(before.get(i));
    if(!delay.has(i))order.push(i);
  }
  return {physical,order};
}
