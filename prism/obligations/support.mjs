// A support is the finite set over which an operand or an operation is
// necessary. Lower the cardinality expressions through the same typed
// observation quotient as their consumers. Storage, work and availability
// have different units. In particular only the *absent* portion of a
// representation incurs construction and persistent allocation.
import {observe} from './observation.mjs';

export function support({inputs,operators,expressions,roots}){
  const producers=Object.entries(expressions).map(([result,[operation,...args]])=>{
    if(!Object.hasOwn(operators,operation))throw Error('unknown support operation');
    const {args:types,result:type,pure}=operators[operation];
    return {operation,signature:{args:types,returns:[type],pure},inputs:args,results:[result]};
  });
  const sources=Object.entries(inputs);
  const copy=[...new Set([...Object.values(inputs),...Object.values(operators).map(op=>op.result)])];
  const {key,manifest,types,used}=observe({sources,producers,roots,copy});
  if([...sources.map(([id])=>id),...Object.keys(expressions)].some(id=>!used.has(id)))
    throw Error('undemanded support');
  return {key,manifest,types};
}

// Emit the actual dataflow. Bindings supply only primitives. Common
// subexpressions receive one slot, irrespective of their consumer or name.
export function lowerSupport({manifest:{steps,outputs}},parameters,bind){
  const slots=[...parameters],lines=[];
  const read=i=>{
    if(typeof slots[i]!=='string')throw Error('unbound support');
    return slots[i];
  };
  for(const {operation,inputs,results} of steps){
    if(results.length!==1||results[0]!==slots.length||!Object.hasOwn(bind,operation))
      throw Error('unbound realization');
    const name='s'+slots.length;
    lines.push('let '+name+'='+bind[operation](...inputs.map(read))+';');
    slots.push(name);
  }
  return {lines,outputs:outputs.map(read)};
}
