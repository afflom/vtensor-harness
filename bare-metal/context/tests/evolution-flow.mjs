// Reconstruct full and retained dependencies independently. The measured
// restore frontier may depend only on the recorded cut and the exact
// predecessor, even if a fresh evaluator could recover the same value.
import assert from 'node:assert/strict';
export function evolutionFlow(bind,platform,model,plan){
  const {evolution:e,arithmetic,runtime}=model.execution;
  assert.equal(plan.decoder,model.modelKappa);
  assert.equal(arithmetic,plan.arithmetic);
  const evidence={};
  for(const key of ['heads','ops','indexed','machine']){
    const pair=plan.artifacts[key];
    assert.match(pair.address,/^blake3:[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(pair.bytes)&&pair.bytes>0);
    evidence[key]=pair;
  }
  const grant=bind('evolve.domain',{identity:plan.decoder,authority:runtime.platform,arithmetic,
    basis:e.basis,precision:[e.scalar,e.rounding],ownership:e.ownership},[platform]);
  const inputs=bind('evolve.input',{inputs:e.ports,head:e.head},[grant]);
  const [prior,key,value,log,gain,query,width]=e.ports.map(([name])=>name);
  const nodes=new Map(e.nodes.map(([name,...op],i)=>[name,{i,op}]));
  assert.equal(nodes.size,e.nodes.length);
  const entry=bind('evolve.origin',{prior,seed:e.initial},[inputs]);
  const predecessor=bind('evolve.predecessor',{prior},[inputs]);
  function expand(path,available){
    const visiting=new Set();
    function resolve(name){
      if(available.has(name))return available.get(name);
      assert.ok(nodes.has(name)&&!visiting.has(name),'unresolved evolution source '+name);
      visiting.add(name);
      const {i,op}=nodes.get(name);
      const deps=op.slice(1).map(resolve);
      const v=bind('evolve.'+path+'.'+i,{name,op},[...new Set(deps)]);
      visiting.delete(name);
      available.set(name,v);
      return v;
    }
    return resolve;
  }
  const current=new Map([key,value,log,gain,width].map(k=>[k,inputs]));
  current.set(prior,bind('evolve.prior',{prior},[entry,predecessor]));
  const live=expand('current',current);
  const next=live(e.successor);
  const project=expand('project',new Map([[e.successor,next],[query,inputs],[width,inputs]]));
  const output=project(e.observe);
  const saved=new Map([[prior,predecessor]]);
  for(const [role,name] of Object.entries(e.retain)){
    assert.ok(current.has(name)&&!saved.has(name),'unavailable retention source');
    saved.set(name,bind('evolve.record.'+role,{name},[current.get(name)]));
  }
  const restored=expand('restored',saved)(e.successor);
  const settle=bind('evolve.settle',{law:e.settle,state:e.successor,observe:e.observe},[next,output,restored]);
  return bind('evolve.linked',evidence,[settle]);
}
