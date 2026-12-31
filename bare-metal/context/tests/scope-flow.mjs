// Independent reader. Derive demand from physical SSA use and validate each
// logical call against the admitted graph. Do not import the linker.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';

function roles(text){
  if(!text)return [];
  return text.split(',').map(x=>x.match(/^Port::([A-Za-z_][A-Za-z_0-9]*)$/)[1]);
}
const distinct=xs=>[...new Set(xs)];
export function inspectScopes(source,models,relations,domain,sequence,regions){
  const {delegates,entries,operations}=domain;
  const expected=new Map();
  for(const [owner,entry] of Object.entries(entries)){
    assert.deepEqual(Object.keys(entry.outputs).sort(),Object.keys(models[owner].observations).sort());
    for(const [key,root] of Object.entries(entry.outputs)){
      assert.ok(!expected.has(key));
      expected.set(key,{graph:models[owner],types:entry.inputs,root});
    }
  }
  const [preamble,...macros]=source.split('macro_rules! ');
  const rights=new Map(),exports=new Map();
  for(const [key,ports] of Object.entries(relations.groups))
    exports.set(key.toUpperCase()+'_PORTS',ports);
  for(const [key,group] of Object.entries(domain.boundaryGroups)){
    const id=key.toUpperCase()+'_PORTS';
    assert.ok(!exports.has(id));
    exports.set(id,relations.boundaries[group]);
  }
  for(const [key,port] of Object.entries(relations.inputs)){
    const id='INPUT_'+key.split(/(?=[A-Z])/).join('_').toUpperCase();
    assert.ok(!exports.has(id));
    exports.set(id,port);
  }
  for(const line of preamble.trim().split('\n').filter(Boolean)){
    const group=line.match(/^const (\w+):\[Port;(\d+)\]=\[(.*)\];$/);
    const input=line.match(/^const (\w+):Port=Port::(\w+);$/);
    if(group||input){
      const key=(group||input)[1];
      const value=group?roles(group[3]):input[2];
      if(group)assert.equal(value.length,Number(group[2]));
      assert.deepEqual(value,exports.get(key),'wrong access binding');
      assert.ok(exports.delete(key));
      continue;
    }
    assert.ok(line.includes('WorkingSet'),'unbound declaration');
    const [,key,ports]=line.match(/^const (\w+): &WorkingSet = &WorkingSet::new\(&\[(.*)\]\);$/);
    assert.ok(!rights.has(key));
    rights.set(key,roles(ports));
  }
  assert.equal(exports.size,0,'incomplete access bindings');
  const records=new Map();
  for(const block of macros){
    const lines=block.trimEnd().split('\n');
    const [,key,params]=lines.shift().match(/^(\w+) \{ \(\$host:ident,(.*)\) => \{\{$/);
    const {graph,types,root}=expected.get(key);
    assert.ok(expected.delete(key));
    assert.equal(lines.pop(),'}}; }');
    const answer=lines.pop();
    const inputKeys=Object.keys(graph.inputs).sort();
    assert.deepEqual(inputKeys.map(k=>graph.inputs[k]),types);
    assert.deepEqual(params.split(','),types.map((_,i)=>'$p'+i+':expr'));
    const env=new Map(),used=new Set(),rows=[],remaining=new Set(graph.nodes),parameters=new Map();
    const demand=name=>{
      assert.ok(env.has(name)&&!used.has(name),'invalid linear read');
      used.add(name);
      return env.get(name);
    };
    for(const line of lines){
      const input=line.match(/^let (_v\d+) = \$p(\d+);$/);
      if(input){
        const [,id,position]=input;
        assert.ok(!env.has(id)&&inputKeys[position]!==undefined);
        assert.ok(!parameters.has(position),'duplicate input binding');
        parameters.set(position,id);
        env.set(id,[inputKeys[position],types[position]]);
        continue;
      }
      const [,pattern,ports,op,args]=line.match(/^let (.+) = Layer\(\(\$host\)\.0,\(\$host\)\.1,const \{ &WorkingSet::new\(&\[(.*)\]\) \}\)\.(\w+)\(([^()]*)\);$/);
      const results=pattern.replace(/^\(|\)$/g,'').split(',');
      const values=args?args.split(',').map(demand):[];
      const sig=operations[op];
      assert.deepEqual(values.map(v=>v[1]),sig.args);
      const matches=[...remaining].filter(([,action,...keys])=>action===op&&keys.length===values.length&&
        keys.every((s,i)=>values[i][0]===s));
      assert.equal(matches.length,1,'missing or ambiguous logical invocation');
      const [node]=matches;
      remaining.delete(node);
      assert.equal(results.length,sig.results.length);
      assert.equal(results.length,node[0].length);
      for(const [i,id] of results.entries()){
        assert.ok(/^_v\d+$/.test(id)&&!env.has(id));
        env.set(id,[node[0][i],sig.results[i].type]);
      }
      rows.push({op,results,ports:roles(ports)});
    }
    assert.deepEqual(demand(answer),[graph.observations[key],root]);
    for(const id of parameters.values())assert.ok(used.has(id),'unused input binding');
    const calls=rows.map(({op,results,ports})=>{
      const indices=results.map((_,i)=>i).filter(i=>used.has(results[i]));
      assert.ok(indices.length,'operation outside observation');
      const live=indices.map(i=>operations[op].results[i]);
      const direct=distinct(live.flatMap(t=>t.reads.flatMap(r=>relations.reads[r])));
      assert.deepEqual(ports,direct,'call-local privilege mismatch');
      const invoked=distinct(live.flatMap(t=>t.invokes)).map(alias=>[alias,delegates[alias].observation]);
      return [op,indices,live.map(t=>t.type),direct,invoked];
    });
    records.set(key,{key,types,root,calls});
  }
  assert.equal(expected.size,0);
  const reached=new Set([sequence.intermediate,...Object.values(sequence.terminal)]);
  const exposed=new Set();
  for(const [key,{calls}] of records){
    // Reachability from each consumer is an independent check on the
    // compiler's reverse propagation over a shared dependency DAG.
    const visible=new Set(),todo=[key],visited=new Set();
    while(todo.length){
      const current=todo.pop();
      if(visited.has(current))continue;
      visited.add(current);
      const row=records.get(current);
      for(const [,,,local,invoked] of row.calls){
        local.forEach(r=>visible.add(r));
        for(const [alias,next] of invoked){
          assert.notEqual(next,key,'recursive privilege');
          const {inputs,result}=delegates[alias];
          assert.deepEqual(records.get(next).types,inputs);
          assert.equal(records.get(next).root,result);
          todo.push(next);
          reached.add(next);
          exposed.add(alias);
        }
      }
    }
    assert.deepEqual([...visible].sort(),regions[key],'incorrect planning extent');
    records.get(key).roles=regions[key];
  }
  assert.deepEqual([...exposed].sort(),Object.keys(delegates).sort());
  assert.deepEqual([...reached].sort(),[...records.keys()].sort());
  assert.deepEqual(Object.keys(regions).sort(),[...records.keys()].sort());
  for(const [alias,{observation}] of Object.entries(delegates))
    assert.deepEqual(rights.get(alias),regions[observation],'unbound delegated view');
  assert.deepEqual(conditions(rights,delegates),relations.boundaries);
  const covered=distinct([...Object.values(regions).flat(),
    ...domain.activation.flatMap(k=>relations.boundaries[k])]).sort();
  assert.deepEqual(covered,[...relations.ports].sort(),'incomplete activation');
  return records;
}
function conditions(rights,delegates){
  return Object.fromEntries([...rights].filter(([key])=>!Object.hasOwn(delegates,key)));
}

export function scopeFlow(bind,kappa,decoder,models,receipt,plan,source,regions){
  const {execution:x}=decoder;
  const {scope,platform}=x.equivalence.substitutions;
  const {resolution,domain,evidence}=scope;
  assert.equal(scope.relation,'result demand');
  const records=inspectScopes(source,models,x.relations,domain,x.runtime.sequence,regions);
  const ordered=[...records.keys()].sort().map(key=>{
    const {types,root,calls,roles}=records.get(key);
    return [key,types,root,calls,roles];
  });
  assert.equal(kappa(Buffer.from(JSON.stringify([ordered,[...domain.activation].sort()]))),resolution);
  const address=kappa(Buffer.from(source));
  assert.equal(address,plan.artifacts.workloads.address);
  assert.equal(address,receipt.artifacts['.local/system/workloads.rs']);
  assert.ok(platform.evidence.includes(evidence));
  const lineage=receipt.witness.platform.predecessors;
  assert.equal(lineage.length,platform.evidence.length);
  const archives=new Map();
  for(const name of readdirSync('checks')){
    const file='checks/'+name+'/continuation.json';
    if(!existsSync(file))continue;
    const bytes=readFileSync(file);
    const id=kappa(bytes);
    if(platform.evidence.includes(id)){
      assert.ok(!archives.has(id));
      archives.set(id,JSON.parse(bytes));
    }
  }
  for(const [i,{identity,stamp,readers}] of lineage.entries()){
    const prior=archives.get(platform.evidence[i]);
    assert.equal(prior.artifacts['.local/system/platform.rs'],stamp);
    assert.deepEqual(Object.keys(readers).sort(),Object.keys(platform.bindings).sort());
    for(const [name,reader] of Object.entries(readers))assert.equal(prior.artifacts[name],reader);
    assert.ok(prior.witness.members.every(old=>receipt.witness.members.some(m=>m.contract===old.contract)));
    assert.match(identity,/^blake3:[a-f0-9]{64}$/);
  }
  const delivery=x.runtime.lexical.delivery;
  if(delivery){
    const parent=archives.get(platform.evidence[0]);
    assert.deepEqual(lineage.slice(1),parent.witness.platform.predecessors);
    for(const [name,[prior,current]] of Object.entries(delivery.bindings)){
      assert.equal(prior,parent.artifacts[name]);
      const lift=x.equivalence.substitutions.grants?.bindings[name];
      if(lift)assert.deepEqual(lift,[current,receipt.artifacts[name]]);
      else assert.equal(current,receipt.artifacts[name]);
    }
    assert.deepEqual(receipt.witness.members.slice(1),parent.witness.members);
  }
  const previous=archives.get(evidence);
  assert.equal(address,previous.artifacts['.local/system/workloads.rs']);
  const seed=bind('scope.model',{scope,authority:decoder.modelKappa},['platform']);
  const direct=new Map();
  for(const [i,[key,types,root,calls]] of ordered.entries()){
    let step=bind('scope.entry.'+i,{key,types,root},[seed]);
    for(const [j,row] of calls.entries())step=bind('scope.call.'+i+'.'+j,row,[step]);
    direct.set(key,step);
  }
  const closures=new Map(),pending=new Set(records.keys());
  while(pending.size){
    const before=pending.size;
    for(const key of pending){
      const {roles,calls}=records.get(key);
      const children=distinct(calls.flatMap(row=>row[4].map(pair=>pair[1])));
      if(!children.every(name=>closures.has(name)))continue;
      closures.set(key,bind('scope.closure.'+closures.size,{key,roles},
        [direct.get(key),...children.map(name=>closures.get(name))]));
      pending.delete(key);
    }
    assert.ok(pending.size<before,'cyclic access proof');
  }
  return bind('scope.linked',{address,resolution},[...closures.values()]);
}
