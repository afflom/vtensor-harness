import assert from 'node:assert/strict';

// Reconstruct the complete continuation addresses from receipts. No import
// from the decoder compiler, access lifter or continuation key generator.
export function transferFlow(bind,hash,platform,projection,model,plan,records,receipt){
  const {facets,operator,modelKappa}=model;
  const {execution}=facets.desiredState;
  const {equivalence,implementation,runtime,...base}=execution;
  const {platform:board,...relations}=runtime;
  const {artifacts,witness,continuation,root}=receipt;
  assert.equal(board,platform.modelKappa);
  assert.equal(receipt.modelKappa,projection.modelKappa);
  assert.equal(plan.decoder,modelKappa);
  assert.equal(records.decoder,modelKappa);
  assert.equal(witness.rule,hash(equivalence));
  assert.equal(equivalence.normal,'immutable view');
  assert.deepEqual(equivalence.observation,['authority','contract']);
  const rule=equivalence.substitutions.residues;
  assert.equal(rule.relation,'finite specialization');
  assert.equal(rule.axis,base.residues.coordinates[0]);
  const authority={...facets.authorization,platform:platform.facets.authorization,operator};
  const input=bind('continuity.inputs',{authority,root,model:projection.modelKappa},['platform']);
  const representation=bind('continuity.rule',{equivalence,implementation,wire:witness.wire,
    record:base.continuation},[input,'residue.linked']);
  const data={...artifacts};
  for(const [name,item] of Object.entries(plan.artifacts))
    assert.equal(data['.local/system/'+name+'.rs'],item.address,'unbound '+name);
  data['.local/system/checkpoint.rs']=witness.wire;
  const ordered=[];
  const accesses=[];
  for(const [index,item] of Object.entries(records.wires)){
    const {graph,subtotal,span,paired}=item.plan;
    const [consumer,lanes,groups,segments,taps]=graph.shape;
    assert.equal(consumer,null);
    const visits=Array.from({length:groups},()=>[]);
    const width=taps*lanes;
    // Recover gain, group and local vector by Euclidean division of
    // a single global activation offset. A join cannot cross a gain.
    for(let pos=0;pos<groups*segments*width;pos+=paired*lanes){
      const gain=Math.floor(pos/width);
      const group=Math.floor(gain/segments);
      const vector=(pos%(segments*width))/(paired*lanes);
      const term={activation:pos,vector};
      const row=visits[group];
      if(!((pos%width)/(paired*lanes)%span))row.push({gain,tree:term});
      else{
        const head=row.at(-1);
        assert.equal(head.gain,gain);
        head.tree=[head.tree,term];
      }
    }
    const entry={tag:Number(index),graph,subtotal,visits,shape:[lanes,groups,paired,taps,segments],gainWidth:segments};
    ordered.push(entry);
    accesses.push(bind('continuity.access.'+index,entry,[representation]));
  }
  assert.equal(hash(ordered),witness.ordered);
  const order=bind('continuity.ordered',{ordered:witness.ordered},accesses);
  const normal=plan.artifacts.residues.address;
  assert.equal(records.program,normal);
  const members=new Map();
  for(const {contract,projection:source} of witness.members){
    const semantics=structuredClone(base);
    const direct=source===normal;
    if(!direct)delete semantics.residues.realization.coordinates;
    assert.ok(!members.has(direct));
    const operands={...data,'.local/system/residues.rs':source};
    const identity={model:projection.modelKappa,weights:root,semantics,relations,authority,artifacts:operands};
    assert.equal(hash(identity),contract,'continuation mismatch');
    const dependency=bind('continuity.basis.'+members.size,{source,identity},[order,input]);
    members.set(direct,bind('continuity.member.'+members.size,{contract},[dependency]));
    if(direct)assert.equal(continuation,contract);
  }
  assert.ok(members.has(true)&&members.has(false));
  assert.equal(witness.normal,continuation);
  assert.match(witness.guard,/^blake3:[0-9a-f]{64}$/);
  return bind('continuity.resolve',{wire:plan.artifacts.checkpoint,guard:witness.guard,
    surface:receipt.surfaceId,normal:continuation},[...members.values()]);
}
