// Reconstruct operand edges independently from the decoder. A recurrent
// field has a previous-version grant and one commit edge, never a cycle
// inside a single transition. The frontier consumes the entire tuple.
import assert from 'node:assert/strict';
export function streamFlow(bind,platform,model,plan){
  const {streams,score,maps,arithmetic}=model.execution;
  const {selection,rank,reduce}=streams;
  const {artifacts}=plan;
  assert.equal(plan.decoder,model.modelKappa);
  assert.equal(plan.arithmetic,arithmetic);
  const record=name=>{
    const artifact=artifacts[name];
    assert.match(artifact.address,/^blake3:[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(artifact.bytes)&&artifact.bytes>0);
    return artifact;
  };
  const grant=bind('stream.model',{decoder:plan.decoder,arithmetic},[platform]);
  const suffix=bind('stream.window',{selection,source:record('suffix')},[grant]);
  const sequence=bind('stream.ordinal',{
    inputs:reduce.inputs,codec:reduce.codec,projection:reduce.projection,
    partition:reduce.partition,order:reduce.order,ownership:reduce.ownership,
    stream:reduce.stream
  },[grant]);
  const law=bind('stream.operations',{score,maps,source:[record('score'),record('maps')]},[grant]);
  const local=new Map();
  function define(env,name,id){
    assert.ok(!env.has(name));
    env.set(name,id);
  }
  function dependencies(value,env,domain){
    if(typeof value==='string'){
      if(['negativeInfinity','zero','one','zero64'].includes(value))return [grant];
      assert.ok(env.has(value),'unresolved stream source');
      return [env.get(value)];
    }
    const [op,...args]=value;
    if(op==='fold'){
      const [axis,carry,seed,update]=args;
      const scope=new Map(env);
      define(scope,carry,domain);
      return [...dependencies(seed,env,domain),...dependencies(update,scope,domain)];
    }
    if(op==='at')return [domain,...dependencies(args[0],env,domain)];
    return [law,...args.flatMap(arg=>dependencies(arg,env,domain))];
  }
  function expression(id,value,env,domain){
    const parents=new Set([domain,...dependencies(value,env,domain)]);
    return bind('stream.'+id,value,[...parents]);
  }
  const index=bind('stream.index',{inputs:rank.inputs},[suffix]);
  for(const [key] of rank.inputs)define(local,key,index);
  const pull=expression('score',rank.value,local,index);
  const order=bind('stream.visible',{source:record('pull')},[pull,suffix,sequence]);
  const step=new Map();
  for(const [key] of reduce.inputs)define(step,key,order);
  for(const [i,[name,initial]] of reduce.state.entries()){
    define(step,name,bind('stream.prior.'+i,{name,initial},[order]));
  }
  for(const [i,[key,value]] of reduce.bindings.entries()){
    define(step,key,expression('binding.'+i,value,step,order));
  }
  const row=expression('update',reduce.transition,step,order);
  const future=reduce.state.map(([, ,next],i)=>expression('next.'+i,next,step,order));
  const settle=bind('stream.commit',{seed:reduce.seed,state:reduce.state},[row,...future]);
  const end=new Map();
  for(const [name] of reduce.state)define(end,name,settle);
  define(end,'gate',sequence);
  const output=expression('finish',reduce.finish,end,settle);
  return bind('stream.linked',record('stream'),[output]);
}
