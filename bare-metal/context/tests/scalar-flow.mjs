// Independently resolve every typed definition from the decoder receipt.
// A case joins evidence for all guards, including refusals. Only one arm
// executes for a given value. No branch trace or private value is exported.
import assert from 'node:assert/strict';
export function scalarFlow(bind,platform,model,plan){
  const {scalars,arithmetic}=model.execution;
  const {functions,scan}=scalars;
  const {artifacts}=plan;
  assert.equal(model.modelKappa,plan.decoder);
  assert.equal(plan.arithmetic,arithmetic);
  for(const name of ['scalars','machine']){
    assert.match(artifacts[name].address,/^blake3:[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(artifacts[name].bytes)&&artifacts[name].bytes>0);
  }
  const results=new Map(),open=new Set();
  const admission=bind('scalar.contract',{arithmetic,decoder:plan.decoder},[platform]);
  function resolve(name){
    if(results.has(name))return results.get(name);
    assert.ok(!open.has(name)&&Object.hasOwn(functions,name));
    open.add(name);
    const {ports,result,body}=functions[name];
    const id='scalar.'+name;
    const grant=bind(id+'.in',{ports,result},[admission]);
    function branch(rows,guard,env,path){
      const input=key=>{assert.ok(env.has(key),'unresolved numerical edge');return env.get(key)};
      function parents(op,args){
        const edges=[guard];
        if(op.startsWith('apply.'))edges.push(resolve(op.slice('apply.'.length)));
        if(op!=='flag'&&op!=='binary64'){
          const params=op==='softplus'?args.slice(1):args;
          edges.push(...params.map(input));
        }
        return [...new Set(edges)];
      }
      for(const [i,row] of rows.slice(0,-1).entries()){
        const [names,op,...args]=row;
        const endpoint=bind(path+'.value.'+i,row,parents(op,args));
        for(const key of names){
          assert.ok(!env.has(key));
          env.set(key,endpoint);
        }
      }
      const [kind,...rest]=rows.at(-1);
      if(kind==='case'){
        const [op,args,branches]=rest;
        const match=bind(path+'.case',{op,args},parents(op,args));
        const arms=branches.map(([fields,body],i)=>{
          const child=path+'.arm.'+i;
          const decision=bind(child+'.guard',{i,fields},[match]);
          const local=new Map(env);
          for(const field of fields){
            assert.ok(!local.has(field));
            local.set(field,decision);
          }
          return branch(body,decision,local,child);
        });
        return bind(path+'.join',{result},arms);
      }
      assert.ok(['yield','refuse'].includes(kind));
      return bind(path+'.'+kind,{kind,rest},parents(kind,rest));
    }
    const endpoint=branch(body,grant,new Map(ports.map(([key])=>[key,grant])),id);
    open.delete(name);
    results.set(name,endpoint);
    return endpoint;
  }
  const scalar=resolve('smooth');
  const parts=['seed','invariant','advance','observe','update'].map(k=>resolve(scan[k]));
  assert.equal(results.size,Object.keys(functions).length);
  const phases=bind('scalar.domain',scan,parts);
  return bind('scalar.linked',{scalars:artifacts.scalars,machine:artifacts.machine},[scalar,phases]);
}
