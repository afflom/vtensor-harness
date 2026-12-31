// Independent inverse of the physical partition. Read a receipt in issuer
// order. Only the original relation tells us where to insert foreign edges.
// The bridge must commit exactly that witness, including every insertion slot.
import assert from 'node:assert/strict';

export function reconstruct(plan,record,hash){
  const producer=new Map(),logical=new Map(plan.steps.map(s=>[s.id,s]));
  const rebuilt=[];
  let last;
  for(const {checkpoint} of [...(record.prior??[]),record]){
    const offset=rebuilt.length;
    const physical=checkpoint.steps.slice();
    const bridge=offset?physical.shift():null;
    const incoming=[];
    for(const {id,payloadKappa,requires} of physical){
      const remote=logical.get(id).requires.flatMap((key,i)=>
        producer.has(key)?[[producer.get(key),key,id,i]]:[]);
      const deps=requires.slice();
      if(remote.length)assert.equal(deps.shift(),bridge.id);
      for(const edge of remote){
        const [,key,,slot]=edge;
        assert(slot<=deps.length);
        deps.splice(slot,0,key);
        incoming.push(edge);
      }
      rebuilt.push({id,payloadKappa,requires:deps});
    }
    if(bridge){
      assert(!logical.has(bridge.id));
      assert.deepEqual(bridge.requires,[]);
      assert.equal(bridge.payloadKappa,hash({last,offset,incoming}));
    }
    last=checkpoint.checkpointKappa;
    for(const {id} of physical){
      assert(!producer.has(id));
      producer.set(id,last);
    }
  }
  assert.deepEqual(rebuilt,plan.steps);
  return last;
}
