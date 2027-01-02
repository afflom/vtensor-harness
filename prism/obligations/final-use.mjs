// A closed projection of one immutable representation. Names and model
// coordinates do not enter the executable lifetime relation.
import {support,lowerSupport} from './support.mjs';

export function finalUse(){
  const inputs={remaining:'consumers',joined:'consumers'};
  const operators={
    discharge:{args:['consumers','consumers'],result:'consumers',pure:true},
    empty:{args:['consumers'],result:'predicate',pure:true}
  };
  const plan=support({inputs,operators,expressions:{
    after:['discharge','remaining','joined'],retire:['empty','after']
  },roots:['after','retire']});
  const {lines,outputs}=lowerSupport(plan,Object.keys(inputs),{
    discharge:(n,m)=>n+'-'+m,empty:x=>x+'===0'
  });
  return {program:plan.key,source:'('+Object.keys(inputs)+')=>{'+lines.join('')+'return ['+outputs+'];}'};
}

// Canonicalize the equality partition by first occurrence. The profile
// cannot supply any payload, activation, numerical result or authority.
export function close(rows){
  const ids=new Map(),counts=[],sizes=[];
  const groups=rows.map(({operands,stride})=>{
    if(!Array.isArray(operands)||!operands.length||!Number.isSafeInteger(stride)||stride<=0)
      throw Error('Invalid demand');
    return operands.map(id=>{
      if(!Number.isSafeInteger(id)||id<=0)throw Error('Missing operand identity');
      if(!ids.has(id)){ids.set(id,ids.size);counts.push(0);sizes.push(stride);}
      const i=ids.get(id);
      if(sizes[i]!==stride)throw Error('Changed representation');
      counts[i]++;
      return i;
    });
  });
  if(!groups.length)throw Error('Empty disclosure');
  return {groups,counts,sizes};
}
