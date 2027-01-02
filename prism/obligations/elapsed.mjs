// Derive exclusive service for *nested* owner intervals. Only siblings
// established as disjoint by the execution binding may enter this sum.
// Work on other lanes and amounts in bytes or operations have no time port.
import {support} from './support.mjs';
import {evaluator} from './evaluate.mjs';

export function elapsed(tree){
  const inputs={},expressions={},roots=[],names=[],edges=[];
  function visit(items,parent){
    for(const [name,children] of Object.entries(items)){
      if(!name||names.includes(name))throw Error('Repeated elapsed interval');
      const id='clock'+names.length;
      names.push(name);
      inputs[id]='duration';
      roots.push(id);
      edges.push([parent,id]);
      visit(children,id);
    }
  }
  visit(tree,null);
  if(!roots.length)throw Error('Empty clock domain');
  const slots=new Map(roots.map(id=>[id,id]));
  for(const [parent,id] of edges)if(parent){
    const next='without'+id;
    expressions[next]=['exclude',slots.get(parent),id];
    slots.set(parent,next);
  }
  const plan=support({inputs,operators:{
    exclude:{args:['duration','duration'],result:'duration',pure:true}
  },expressions,roots:roots.map(id=>slots.get(id))});
  const evaluate=evaluator(plan,{exclude:(span,child)=>{
    if(child>span)throw Error('Overlapping or incomplete clock evidence');
    return span-child;
  }});
  return {plan,partition(record){
    const values=names.map(name=>record[name]);
    if(Object.keys(record).length!==values.length||!values.every(x=>Number.isSafeInteger(x)&&x>=0))
      throw Error('Invalid clock evidence');
    const result=evaluate(...values);
    return Object.fromEntries(names.map((k,i)=>[k,result[i]]));
  }};
}
