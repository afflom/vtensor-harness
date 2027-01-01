import assert from 'node:assert/strict';

// Reconstruct the complete continuation addresses from receipts. No import
// from the decoder compiler, access lifter or continuation key generator.
export function transferFlow(bind,hash,platform,projection,model,plan,records,receipt,alphabet,revision){
  const {facets,operator,modelKappa}=model;
  const {execution}=facets.desiredState;
  const {equivalence,implementation,runtime,...base}=execution;
  const {platform:board,...original}=runtime;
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
  for(const [name,item] of Object.entries(plan.artifacts)){
    const key='.local/system/'+name+'.rs';
    if(name==='frontier'&&witness.delivery){
      assert.equal(item.address,witness.delivery.after,'unbound delivery');
      assert.equal(data[key],witness.delivery.before,'unbound predecessor');
    }else assert.equal(data[key],item.address,'unbound '+name);
  }
  const grant=equivalence.substitutions.grants;
  if(grant){
    const unit='.local/system/grants.rs';
    assert.equal(data[unit],witness.grant.unit);
    delete data[unit];
    for(const [key,[prior,next]] of Object.entries(grant.bindings)){
      assert.equal(data[key],next);
      data[key]=prior;
    }
  }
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
  const packing=equivalence.substitutions.alphabet;
  const dependencies=[order,input];
  if(packing){
    assert.equal(alphabet.decoder,modelKappa);
    assert.deepEqual(witness.entries,alphabet.tables.map(({name,bytes,count,alignment})=>({name,bytes,count,alignment})));
    const law=bind('continuity.alphabet.law',{packing,grids:base.representations.grids},[representation]);
    const needs=alphabet.tables.map(entry=>bind('continuity.alphabet.'+entry.name,entry,[law]));
    dependencies.push(bind('continuity.alphabet.linked',{firmware:alphabet.firmware,
      host:alphabet.host,product:plan.artifacts.integer,workers:alphabet.workers},needs));
  }
  const placement=equivalence.substitutions.placement;
  if(placement){
    const {selection,cost,measurement}=original.storage;
    const {domains,...constraints}=selection;
    const files=['.local/system/costs.rs','src/arena.rs'];
    assert.deepEqual(Object.keys(placement.inputs).sort(),files);
    assert.deepEqual(placement.linked,Object.fromEntries(files.map(f=>[f,data[f]])));
    const prices=bind('continuity.placement.price',{constraints,cost,measurement},[representation]);
    const choices=Object.entries(domains).sort(([a],[b])=>a<b?-1:1).map(([key,domain])=>
      bind('continuity.placement.'+key,domain,[prices]));
    const before=bind('continuity.placement.prior',{inputs:placement.inputs,evidence:placement.evidence},[input]);
    dependencies.push(bind('continuity.placement.linked',{linked:placement.linked,preserve:placement.preserve,
      product:plan.artifacts.costs},[...choices,before]));
  }
  const rebinding=equivalence.substitutions.platform;
  if(rebinding){
    assert.equal(witness.platform.linked,plan.artifacts.platform.address);
    dependencies.push(bind('continuity.platform.identity',{rebinding,proof:witness.platform},[input,representation]));
  }
  const recording=equivalence.substitutions.successors;
  if(recording){
    assert.equal(witness.recording.resolution,recording.resolution);
    assert.deepEqual(Object.keys(witness.recording.before).sort(),['.local/system/machine.rs','src/decode.rs']);
    for(const path of Object.keys(witness.recording.before))assert.equal(witness.recording.after[path],data[path]);
    dependencies.push(bind('continuity.recording',{recording,proof:witness.recording},[representation]));
  }
  if(equivalence.substitutions.frontier){
    const {previous,caller,projection,resolution}=witness.frontier;
    assert.equal(data['.local/system/frontier.rs'],projection);
    assert.equal(data['src/decode.rs'],caller);
    assert.equal(equivalence.substitutions.frontier.resolution,resolution);
    data['src/decode.rs']=previous;
    delete data['.local/system/frontier.rs'];
    let before='continuity.recording';
    const {choice}=witness.frontier;
    if(choice){
      assert.equal(data['src/selection.rs'],choice.adapter);
      assert.equal(data['.local/system/winner.rs'],choice.unit);
      data['src/selection.rs']=choice.prior;
      delete data['.local/system/winner.rs'];
      before=bind('continuity.choice',choice,[before]);
    }
    dependencies.push(bind('continuity.frontier',witness.frontier,[before]));
  }
  if(equivalence.substitutions.ancestry){
    const {ancestry}=witness;
    assert.equal(data['src/paths.rs'],ancestry.adapter);
    assert.equal(data['.local/system/ancestry.rs'],ancestry.unit);
    assert.equal(equivalence.substitutions.ancestry.resolution,ancestry.resolution);
    data['src/paths.rs']=ancestry.prior;
    delete data['.local/system/ancestry.rs'];
    dependencies.push(bind('continuity.ancestry',ancestry,['continuity.frontier']));
  }
  if(equivalence.substitutions.residency){
    const {residency}=witness;
    assert.equal(data['src/reuse.rs'],residency.adapter);
    assert.equal(data['.local/system/residency.rs'],residency.unit);
    assert.equal(equivalence.substitutions.residency.resolution,residency.resolution);
    data['src/reuse.rs']=residency.prior;
    delete data['.local/system/residency.rs'];
    dependencies.push(bind('continuity.residency',residency,['continuity.frontier']));
  }
  if(equivalence.substitutions.products){
    const {products}=witness;
    assert.equal(data['src/products.rs'],products.adapter);
    assert.equal(data['.local/system/resolution.rs'],products.unit);
    assert.equal(equivalence.substitutions.products.resolution,products.resolution);
    data['src/products.rs']=products.prior;
    delete data['.local/system/resolution.rs'];
    dependencies.push(bind('continuity.products',products,['continuity.frontier']));
  }
  const delivery=original.lexical.delivery;
  if(delivery){
    const {domain,quotient,bindings}=delivery;
    assert.deepEqual(witness.ingress,{domain:hash(domain),quotient,bindings});
    assert.equal(bindings['.local/system/partition.rs'][1],plan.artifacts.partition.address);
    dependencies.push(bind('continuity.ingress',witness.ingress,[representation,'continuity.platform.identity']));
  }
  const priorStamps=new Map(revision?.history.map(row=>[row.stamp,row]));
  const lexicalBoundary=revision?.history.find(row=>!row.ingress);
  if(revision)assert(lexicalBoundary);
  for(const {contract,projection:source,dictionary,prior,platform:stamp,captured} of witness.members){
    const relations=structuredClone(original);
    const semantics=structuredClone(base);
    const direct=source===normal;
    if(!direct)delete semantics.residues.realization.coordinates;
    const operands={...data,'.local/system/residues.rs':source};
    let key=direct;
    if(packing){
      assert.match(dictionary,/^blake3:[0-9a-f]{64}$/);
      const linked=dictionary===plan.artifacts.integer.address;
      operands['.local/system/integer.rs']=dictionary;
      assert.ok(!linked||direct,'missing inverse step');
      key=linked?'aligned':direct;
    }
    if(placement){
      assert.equal(typeof prior,'boolean');
      if(prior){
        delete relations.storage.selection;
        Object.assign(operands,placement.inputs);
      }else{
        assert.equal(key,'aligned');
        key='active';
      }
    }
    if(rebinding){
      if(stamp===witness.platform.linked){
        assert.equal(key,'active');
        key='current';
      }else{
        if(rebinding.bindings){
          const {predecessors,bindings}=witness.platform;
          assert.deepEqual(bindings,rebinding.bindings);
          assert.deepEqual(Object.keys(bindings).sort(),['src/runtime.rs','src/team.rs']);
          assert.equal(predecessors.length,rebinding.evidence.length);
          const index=predecessors.findIndex(item=>item.stamp===stamp);
          assert.ok(index>=0,'unknown predecessor');
          if(index!==predecessors.length-1){
            assert.equal(key,'active');
            key=stamp;
          }
          for(const [file,[previous,active]] of Object.entries(bindings)){
            assert.equal(operands[file],active);
            // Each admitted reader is recovered from that predecessor's
            // own artifact map. Earlier receipts had one predecessor ABI.
            if(equivalence.substitutions.scope){
              const value=predecessors[index].readers[file];
              // The archived reader at each historical index is checked
              // against its own full continuation receipt by scopeFlow.
              if(!delivery||index===0)assert.ok(value===previous||value===active,'unverified platform reader');
              operands[file]=value;
            }else operands[file]=previous;
          }
        }else assert.equal(stamp,witness.platform.prior);
        operands['.local/system/platform.rs']=stamp;
      }
    }
    const epoch=priorStamps.get(stamp);
    if(revision&&stamp!==witness.platform.linked){
      assert(epoch,'unattested predecessor');
      operands['.local/system/workloads.rs']=epoch.workload;
      if(epoch.protocol)operands['.local/system/protocol.rs']=epoch.protocol;
      if(epoch.ingress)assert.deepEqual(epoch.ingress,witness.ingress);
    }
    if(delivery&&stamp!==witness.platform.linked&&!epoch?.ingress){
      delete relations.lexical.delivery;
      for(const [path,[old,live]] of Object.entries(delivery.bindings)){
        assert.equal(operands[path],live);
        operands[path]=old;
      }
    }
    if(recording){
      assert.equal(typeof captured,'boolean');
      const predecessor=delivery?(revision?lexicalBoundary.stamp:witness.platform.predecessors[0].stamp):'current';
      if(captured)assert.ok(key==='current'||key===predecessor||epoch?.ingress);
      else{
        Object.assign(operands,witness.recording.before);
        if(key===predecessor)key='previous';
      }
    }
    assert.ok(!members.has(key));
    const identity={model:projection.modelKappa,weights:root,semantics,relations,authority,artifacts:operands};
    assert.equal(hash(identity),contract,'continuation mismatch');
    const dependency=bind('continuity.basis.'+members.size,{source,identity},dependencies);
    members.set(key,bind('continuity.member.'+members.size,{contract},[dependency]));
    if(key===(rebinding?'current':placement?'active':packing?'aligned':true))assert.equal(continuation,contract);
  }
  if(recording)assert.ok(members.has('previous'));
  if(rebinding)assert.ok(members.has('current'));
  if(rebinding?.bindings)for(const {stamp} of witness.platform.predecessors.slice(0,-1))
    assert.ok(members.has(stamp),'missing predecessor');
  if(placement)assert.ok(members.has('active'));
  if(packing)assert.ok(members.has('aligned'));
  assert.ok(members.has(true)&&members.has(false));
  assert.equal(witness.normal,continuation);
  assert.match(witness.guard,/^blake3:[0-9a-f]{64}$/);
  return bind('continuity.resolve',{wire:plan.artifacts.checkpoint,guard:witness.guard,
    surface:receipt.surfaceId,normal:continuation},[...members.values()]);
}
