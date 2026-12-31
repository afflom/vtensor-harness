// Read the published SSA program independently of the scheduler. Recover
// logical dependencies from the *physical* def-use edges, including the
// factor moved from each settlement into its producing operation.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';

export function liftFold(source,graph,domain,order,bind){
  const {ports,inputs,output,observation,borrow,reduction}=domain;
  const {coordinate,value,factor,domain:axes,transition,carry}=reduction;
  assert.deepEqual(axes,[...order.partition,order.axis]);
  assert.deepEqual(axes,order.address);
  assert.equal(transition,order.transition);
  assert.equal(order.delivery,'ascending');
  assert.equal(order.settlement,'afterLast');
  assert.equal(order.ownership,'moveFirst');
  assert.deepEqual(order.available.slice(1).sort(),['predecessor','producer']);
  assert.equal(order.available[0],'max');
  assert.equal(new Set([coordinate,value,factor,carry]).size,4);
  const lines=source.split('\n');
  assert.equal(lines.pop(),'');
  assert.equal(lines.pop(),'}}; }');
  const root=lines.pop();
  const args=inputs.map((_,i)=>'$p'+i+':expr');
  assert.equal(lines.shift(),'macro_rules! '+observation+' { ($host:ident,'+args.join(',')+') => {{');
  const scope=new Map(),terms=new Map(),uses=new Map();
  const permit=bind('fold.interface',{domain,order},['platform']);
  function define(slot,type,key,owner,part,step){
    assert.match(slot,/^_v[0-9]+$/);
    assert.ok(!scope.has(slot)&&!terms.has(key));
    const item={slot,type,key,owner,part,step};
    scope.set(slot,item);
    terms.set(key,item);
    uses.set(slot,0);
  }
  const incoming=Object.entries(graph.inputs).sort(([a],[b])=>a<b?-1:a>b?1:0);
  assert.deepEqual(incoming.map(([,t])=>t),inputs);
  for(const [i,[key,type]] of incoming.entries()){
    const [,slot,p]=lines.shift().match(/^let (_v\d+) = \$p(\d+);$/);
    assert.equal(Number(p),i);
    define(slot,type,key,null,i,permit);
  }
  const pending=new Set(graph.nodes);
  const prefixes=new Map();
  let previous=permit;
  for(const [i,line] of lines.entries()){
    const [,target,op,params]=line.match(/^let (\(_v\d+(?:,_v\d+)+\)|_v\d+) = \(\$host\)\.([a-zA-Z][a-zA-Z_0-9]*)\(([^()]*)\);$/);
    const {args,returns}=ports[op];
    const out=target.replace(/[()]/g,'').split(',');
    assert.equal(out.length,returns.length);
    const physical=params===''?[]:params.split(',').map(k=>{
      assert.ok(scope.has(k),'unavailable physical operand');
      uses.set(k,uses.get(k)+1);
      return scope.get(k);
    });
    const logical=physical.slice();
    const unpacked=physical.filter(x=>x.type===carry);
    const dependencies=new Set([previous,...physical.map(x=>x.step)]);
    if(unpacked.length){
      assert.equal(unpacked.length,1);
      const prefix=unpacked[0];
      const gain=prefixes.get(prefix.slot);
      assert.ok(gain,'unowned prefix');
      prefixes.delete(prefix.slot);
      logical[logical.indexOf(prefix)]={...prefix,type:value};
      logical.splice(args.indexOf(factor),0,gain);
      dependencies.add(gain.step);
    }
    let gain;
    if(returns.includes(value)){
      gain=logical.pop();
      const indices=logical.filter(x=>x.type===coordinate);
      assert.equal(indices.length,1);
      assert.ok(gain.owner&&gain.owner===indices[0].owner&&gain.type===factor,'unrelated factor');
      assert.notEqual(gain.part,indices[0].part);
    }
    assert.deepEqual(logical.map(x=>x.type),args);
    const keys=logical.map(x=>x.key);
    const matches=[...pending].filter(([,name,...keysIn])=>op===name&&
      keysIn.length===keys.length&&keysIn.every((k,j)=>k===keys[j]));
    assert.equal(matches.length,1,'unbound or ambiguous invocation');
    const node=matches[0];
    pending.delete(node);
    assert.equal(node[0].length,out.length);
    previous=bind('fold.call.'+i,{op,args:physical.map(x=>x.slot),out,keys,returns},[...dependencies]);
    for(const [part,slot] of out.entries()){
      const prefix=returns[part]===value;
      if(prefix)prefixes.set(slot,gain);
      define(slot,prefix?carry:returns[part],node[0][part],node,part,previous);
    }
  }
  assert.equal(pending.size,0);
  assert.equal(prefixes.size,0);
  assert.deepEqual(graph.observations,{[observation]:scope.get(root).key});
  assert.equal(scope.get(root).type,output);
  uses.set(root,uses.get(root)+1);
  for(const [slot,count] of uses){
    assert.ok(count>0&&(count===1||borrow.includes(scope.get(slot).type)),'physical ownership violation');
  }
  return previous;
}

export function foldFlow(bind,kappa,decoder,plan,receipt,source){
  const x=decoder.execution;
  const {evidence,domain,relation}=x.equivalence.substitutions.fold;
  assert.equal(relation,'ordered prefix');
  assert.equal(plan.decoder,decoder.modelKappa);
  const records=readdirSync('checks').map(k=>'checks/'+k+'/continuation.json')
    .filter(f=>existsSync(f)&&kappa(readFileSync(f))===evidence);
  assert.equal(records.length,1);
  const old=JSON.parse(readFileSync(records[0]));
  const issued=liftFold(source,x.runtime.mixture,domain,x.ordered,bind);
  const programs=[];
  for(const name of ['release','maps','mixture']){
    const field='.local/system/'+name+'.rs';
    const item=plan.artifacts[name];
    assert.equal(item.address,receipt.artifacts[field]);
    assert.equal(item.address,old.artifacts[field]);
    if(name==='mixture'){
      assert.equal(item.address,kappa(Buffer.from(source)));
      assert.equal(item.bytes,Buffer.byteLength(source));
    }
    programs.push(bind('fold.'+name,item,[issued]));
  }
  return bind('fold.settlement',{evidence,relation,decoder:decoder.modelKappa},programs);
}
