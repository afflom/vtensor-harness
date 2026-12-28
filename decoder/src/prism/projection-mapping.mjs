// A mapping covers addresses. Only a successful reader and a live claim
// establish an executable representation. Never transport a guessed row.
import {executionPrice} from './execution-prices.mjs';

export function projectionMapping({heap,addressable,memory,grow,unit,coordinate,available,frontier}){
  const valid=n=>Number.isSafeInteger(n)&&n>0;
  if(!valid(unit))throw Error('Invalid mapping unit');
  const coverage=new Map();
  let resident=0,extensions=0,planned=0,expanded=0,edge=heap;
  // Growing linear memory invalidates every host view. Price that
  // provider-wide event independently of an individual row conversion.
  const growth=executionPrice(),optional=executionPrice();
  function growthPrice(end){
    if(end<=memory.buffer.byteLength)return 0;
    return optional.estimate??growth.estimate??null;
  }
  function extend(end,conversion=false){
    const before=memory.buffer.byteLength;
    if(end<=before)return;
    const start=performance.now();
    grow(end-before);
    const elapsed=(performance.now()-start)*1000;
    growth.add(elapsed);
    if(conversion)optional.add(elapsed);
    if(memory.buffer.byteLength<end)throw Error('Incomplete projection mapping');
    extensions++;
    expanded+=memory.buffer.byteLength-before;
  }
  function cover(missing){
    if(!missing)return;
    if(!valid(missing))throw Error('Invalid mapping demand');
    // Only vacant grant can be committed ahead of a claim. Never evict
    // an operand or request extra capacity to grow the mapping.
    const bound=Math.min(heap+addressable,heap+resident+available());
    // The last live weight can lie beyond the sum of its predecessors
    // because workspaces have their own lifetimes. Retiring that weight
    // invalidates the frontier, without moving any surviving view.
    edge??=frontier();
    const end=Math.min(edge+missing,Math.floor(bound/unit)*unit);
    if(end<=memory.buffer.byteLength)return;
    extend(end);
    planned++;
  }
  function adjust(key,amount,end,physical=amount){
    const next=(coverage.get(key)??0)+amount;
    if(!Number.isSafeInteger(next)||next<0)throw Error('Invalid projection coverage');
    if(next)coverage.set(key,next);
    else coverage.delete(key);
    resident+=physical;
    if(amount>0&&edge!==undefined)edge=Math.max(edge,end);
    if(amount<0&&edge===end)edge=undefined;
  }
  // Distinct selected ordinals imply a minimum volume, without disclosing
  // their identities. Alias and overlapping selection sets only establish
  // the greatest lower bound known for that operand.
  function compile(requests){
    const volumes=new Map();
    for(const {operand,ordinals} of requests){
      const units=operand.shape[2]??1;
      const stride=operand.bytes/units;
      if(!valid(stride)||!valid(ordinals)||ordinals>units)
        throw Error('Invalid projection domain');
      const key=coordinate(operand);
      volumes.set(key,Math.max(volumes.get(key)??0,ordinals*stride));
    }
    return ()=>{
      let missing=0;
      for(const [key,bytes] of volumes)missing+=Math.max(0,bytes-(coverage.get(key)??0));
      cover(missing);
    };
  }
  return {compile,extend,adjust,cover,growthPrice,
    stats:()=>({resident,extensions,planned,expanded})};
}
