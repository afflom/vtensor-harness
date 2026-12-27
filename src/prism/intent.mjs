// A capability word is a transport unit of the Console guest, never the
// operation catalog. The catalog belongs to the reachable graph alone.
import {timeline} from './schedule.mjs';
import {canonicalJson} from '../../node_modules/prism-code/src/archive.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import contract from '../../prism/capabilities.json' with {type:'json'};
import {bindLifecycle} from './execution.mjs';

const utf8=new TextEncoder();
export const identity=value=>kappa(utf8.encode(canonicalJson(value)));
const bound=bindLifecycle(contract);
export const capabilityGuest=Object.freeze({...bound,states:Object.freeze(bound.states),events:Object.freeze(bound.events)});
const {guest,modelKappa}=capabilityGuest;
const bits=Uint32Array.BYTES_PER_ELEMENT*8;
for (const {executionResult:r} of contract.runs) {
  if (guest.kappa_eval(r.x,r.y)!==r.kappaEval || r.kappaEval!==(r.x & ~r.y))
    throw Error('Capability replay mismatch');
}
const label=x=>typeof x==='string' && x.length>0;
export function missing(required,offered,authorized) {
  if(![required,offered,authorized].every(a=>Array.isArray(a)||a instanceof Set))
    throw Error('Missing capabilities or authority');
  const need=Array.from(new Set(required));
  const able=new Set(offered),allowed=new Set(authorized);
  const result=[];
  for (let offset=0;offset<need.length;offset+=bits) {
    let demand=0,grant=0;
    const length=Math.min(bits,need.length-offset);
    for (let i=0;i<length;i++) {
      const op=need[offset+i];
      if(!label(op))throw Error('Invalid computational requirement');
      demand|=1<<i;
      if(able.has(op)&&allowed.has(op))grant|=1<<i;
    }
    const absent=guest.kappa_eval(demand,grant);
    for(let i=0;i<length;i++)if(absent & (1<<i))result.push(need[offset+i]);
  }
  return result;
}

export function computation(operation,semantics,operands,prior) {
  if(!label(operation)||!isLabel(6,semantics)||!isLabel(6,prior)||
    !Array.isArray(operands)||!operands.every(id=>isLabel(6,id)))throw Error('Invalid operation identity');
  const body={operation,semantics,operands:Object.freeze([...operands]),prior};
  return Object.freeze({...body,key:identity(body)});
}

// Resolve named edges once. Local names and declaration order cannot create
// extra work or conflate operations with different ordered dependencies.
const compiled=new WeakSet();
export function compileIntent({nodes,outputs},bindings,prior) {
  const resolved=new Map(Object.entries(bindings)),byId=new Map(),visiting=new Set();
  if (!Array.isArray(outputs)||!outputs.length||!Array.isArray(nodes)||!isLabel(6,prior)||
      [...resolved].some(([name,key])=>!label(name)||!isLabel(6,key)))throw Error('Invalid graph inputs');
  for(const node of nodes) {
    if(!label(node.id)||byId.has(node.id)||resolved.has(node.id)||!Array.isArray(node.inputs))
      throw Error('Invalid or duplicate graph node');
    byId.set(node.id,node);
  }
  const schedule=new Map();
  for(const output of outputs) {
    const stack=[{id:output,index:0}];
    while(stack.length) {
      const frame=stack.at(-1),id=frame.id;
      if(resolved.has(id)){stack.pop();continue;}
      const node=byId.get(id);
      if(!node)throw Error('Missing graph dependency '+id);
      visiting.add(id);
      if(frame.index<node.inputs.length) {
        const next=node.inputs[frame.index++];
        if(visiting.has(next))throw Error('Cyclic computational dependency');
        if(!resolved.has(next))stack.push({id:next,index:0});
        continue;
      }
      const op=computation(node.operation,node.semantics,node.inputs.map(k=>resolved.get(k)),prior);
      schedule.set(op.key,op);
      resolved.set(id,op.key);
      visiting.delete(id);
      stack.pop();
    }
  }
  const results=Object.freeze(outputs.map(id=>resolved.get(id)));
  const steps=Object.freeze([...schedule.values()]);
  const requirements=Object.freeze([...new Set(steps.map(s=>s.operation))]);
  const intent=Object.freeze({key:identity({results,prior}),prior,steps,results,requirements});
  compiled.add(intent);
  return intent;
}

// Authority is supplied by the admitted application. Measurements describe
// the complete placement, including shared dependencies and peak live bytes.
export function admitIntent(intent,offered,authorized) {
  if(!compiled.has(intent))throw Error('Unbound computational graph');
  const absent=missing(intent.requirements,offered,authorized);
  if(absent.length)throw Error('Missing capabilities: '+absent.join(', '));
  return identity({guest:modelKappa,intent:intent.key,requirements:intent.requirements});
}

export function cheaper(best,micros,bytes) {
  return !best || micros<best.micros || (micros===best.micros && bytes<best.bytes);
}
export function resolveIntent(intent,placements) {
  if(!compiled.has(intent))throw Error('Unbound computational graph');
  let best;
  for(const {provider,representation,capacity,operations,grants,schedule} of placements) {
    if (!isLabel(6,provider)||!label(representation)||!Number.isSafeInteger(capacity)||
        capacity<0||!schedule||
        !Array.isArray(operations)||!Array.isArray(grants)||
        missing(intent.requirements,operations,grants).length)continue;
    const costs=timeline(intent,schedule);
    const {micros,peakBytes:bytes}=costs;
    if(bytes>capacity)continue;
    if(cheaper(best,micros,bytes)) {
      const admission=admitIntent(intent,operations,grants);
      const placement=identity({admission,provider,representation,capacity,bytes,schedule:identity(schedule)});
      best=Object.freeze({placement,provider,representation,bytes,micros,admission,costs});
    }
  }
  if(!best)throw Error('No admissible computational placement');
  return best;
}
