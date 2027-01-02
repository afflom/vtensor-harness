// Whole verified-source candidates occupy the entire logical domain. A
// filename locates an operand. Only the ordinary fixed/leaf proofs admit it.
import {support,lowerSupport} from './support.mjs';
import {identity} from '../../src/prism/intent.mjs';

export function whole(model){
  const {shards,root}=model;
  if(!shards.length||identity(shards.map(({bytes,kappa})=>({bytes,kappa})))!==root)
    throw Error('Invalid logical source');
  const positions=new Map();
  const slots=shards.map(({bytes,url,kappa})=>{
    const name=new URL(url).pathname.split('/').at(-1);
    if(!Number.isSafeInteger(bytes)||bytes<1||!name||!/^blake3:[0-9a-f]{64}$/.test(kappa))
      throw Error('Invalid physical source');
    if(positions.has(name)&&positions.get(name)!==kappa)throw Error('Ambiguous source');
    positions.set(name,kappa);
    return {name,bytes,kappa};
  });
  const plan=support({
    inputs:{expected:'address',actual:'address',required:'bytes',extent:'bytes'},
    operators:{bound:{args:['address','address'],result:'truth',pure:true},
      covers:{args:['bytes','bytes'],result:'truth',pure:true},
      both:{args:['truth','truth'],result:'truth',pure:true}},
    expressions:{owner:['bound','expected','actual'],complete:['covers','required','extent'],
      eligible:['both','owner','complete']},roots:['eligible']
  });
  const same=(a,b)=>a+'==='+b;
  const {lines,outputs}=lowerSupport(plan,['slot.kappa','shard.kappa','shard.bytes','file.size'],
    {bound:same,covers:same,both:(a,b)=>a+'&&'+b});
  const program='(slot,shard,file)=>{'+lines.join('')+'return '+outputs[0]+'}';
  return {root,slots,relation:plan.key,program};
}
