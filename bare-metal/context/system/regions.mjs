// Causal regions. A root names the effect demanded at the region boundary.
// Definitions can be given in any order. An edge takes the capability left
// by its unique predecessor. Alternatives must agree where they rejoin.
import assert from 'node:assert/strict';
import {identifier,terms} from './chain.mjs';

const check=(value,keys)=>assert.deepEqual(Object.keys(value).sort(),keys.split(' ').sort(),
  'incomplete causal region');
const owns=(object,key)=>Object.hasOwn(object,key);
const get=(map,key)=>{
  assert.ok(typeof key==='string'&&owns(map,key),'unresolved region '+key);
  return map[key];
};
const tab='    ';
function parents(region){
  check(region,'root nodes');
  const seen=new Set(),order=[];
  let key=region.root;
  while(key!==null){
    identifier(key);
    assert.ok(!seen.has(key),'cyclic local dependency');
    seen.add(key);
    const edge=get(region.nodes,key);
    order.push([key,edge]);
    key=edge.prior;
  }
  assert.ok(order.length&&seen.size===Object.keys(region.nodes).length,'unobserved operation');
  return order.reverse();
}

// Lift an operation protocol into a scoped lease. Work can cross the
// boundary only at the original phase. The caller still checks every join,
// feedback edge, short circuit and observation against the resulting state.
export function exclusiveEffects({take,give,uses},protocol,entry){
  const names=new Set([take,give,...uses]);
  assert.equal(names.size,2+uses.length,'aliased custody operations');
  assert.ok(!owns(protocol,take)&&!owns(protocol,give));
  const owned=phase=>JSON.stringify([take,phase]);
  const effects=Object.fromEntries(Object.entries(protocol).map(([op,pair])=>[op,pair.map(owned)]));
  for(const op of uses)if(!owns(effects,op))effects[op]=[owned(entry),owned(entry)];
  effects[take]=[entry,owned(entry)];
  effects[give]=[owned(entry),entry];
  return effects;
}

// Optional values carry their projected type. A write requires a unique
// binding; target mutability is inferred from observed uses.
export function regions(graph,parameters,result,abi,transitions,authority){
  const trace=[],events=[],needed=new Set(),units=new Set(),locals=new Set();
  const term=terms(abi,needed,trace);
  const env=new Map(Object.entries(parameters).map(([text,type])=>[text,{text,type}]));
  const mutable=new Set();
  let observations=0;
  function bind(scope,key,type){
    identifier(key);
    assert.ok(!scope.has(key),'duplicate operand '+key);
    const binding=Symbol(key);
    scope.set(key,{text:key,type,binding});
    locals.add(binding);
    return binding;
  }
  function item(type){
    assert.match(type,/^optional:[a-zA-Z]+$/,'expected optional value');
    return type.slice('optional:'.length);
  }
  function emit(region,source,entry,indent,defer,path){
    const scope=new Map(source),lines=[];
    let live=entry,closed=false;
    const put=text=>lines.push(typeof text==='function'?()=>indent+text():indent+text);
    function evaluate(node,want){
      const start=trace.length;
      const v=term(node,scope,indent,want);
      for(const [action] of trace.slice(start)){
        if(abi[action]?.[2]==='attempt'){
          assert.equal(live,authority,'unsettled fallible expression');
          assert.equal(result,'result:'+abi[action][0].split(' ')[1],'unhandled error domain');
        }
        if(!owns(transitions,action))continue;
        const [from,to]=transitions[action];
        if(from!==to)assert.equal(action,node[0],'nested linear effect');
        assert.equal(live,from,'unauthorized effect '+action);
        live=to;
      }
      function access(tree){
        if(!Array.isArray(tree))return;
        const [op,...args]=tree;
        for(const n of abi[op]?.[5]??[]){
          if(typeof args[n]==='string')writable(args[n]);
        }
        args.forEach(access);
      }
      access(node);
      return v.text;
    }
    function exit(mode){
      assert.equal(live,mode,'unsettled capability');
      closed=true;
    }
    function writable(key){
      assert.ok(scope.has(key),'missing writable slot');
      mutable.add(scope.get(key).binding??key);
    }
    function child(inner,childScope,kind,carry=defer){
      const next=emit(inner,childScope,live,indent+tab,carry,path.concat(kind));
      lines.push(...next.lines);
      return next;
    }
    for(const [key,edge] of parents(region)){
      assert.ok(!closed,'operation after settlement');
      const {prior,...node}=edge;
      const at=trace.length,from=live;
      const unit=path.concat(key);
      path.push(key);
      const exact=keys=>check(node,keys);
      if(owns(node,'value')){
        exact('value outputs');
        assert.ok(Array.isArray(node.outputs));
        const expression=evaluate(node.value);
        const type=trace.length>at?trace.at(-1)[1]:scope.get(node.value).type;
        if(!node.outputs.length){
          assert.equal(type,'effect','unobserved value');
          put(expression+';');
        }else{
          const names=node.outputs,types=type.split(' ');
          assert.equal(types.length,names.length);
          assert.ok(!types.includes('effect')&&names.some(Boolean));
          const slots=names.map((name,i)=>name===null?null:bind(scope,name,types[i]));
          const pattern=Array.isArray(node.value)&&abi[node.value[0]]?.[6];
          put(()=>{
            const bindings=names.map((n,i)=>n===null?'_':(mutable.has(slots[i])?'mut ':'')+n);
            if(pattern){
              const [record,...keys]=pattern;
              assert.equal(keys.length,names.length);
              const fields=keys.map((k,i)=>k===names[i]?bindings[i]:k+':'+bindings[i]);
              return 'let '+record+'{'+fields.join(',')+'}='+expression+';';
            }
            return 'let '+(bindings.length===1?bindings[0]:'('+bindings.join(',')+')')+'='+expression+';';
          });
        }
      }else if(owns(node,'update')){
        exact('update successor');
        writable(node.update);
        put(node.update+'='+evaluate(node.successor,scope.get(node.update).type)+';');
      }else if(owns(node,'select')){
        exact('select yes no');
        const test=evaluate(node.select,'flag');
        assert.equal(live,from,'effectful guard');
        put('if '+test+'{');
        const yes=child(node.yes,scope,'yes');
        let no={live,closed:false};
        if(node.no!==null){
          put('}else{');
          no=child(node.no,scope,'no');
        }
        put('}');
        if(!yes.closed&&!no.closed)assert.equal(yes.live,no.live,'inconsistent branch effects');
        closed=yes.closed&&no.closed;
        live=yes.closed?no.live:yes.live;
      }else if(owns(node,'presence')){
        exact('presence bind branch');
        const expr=evaluate(node.presence);
        const valueType=trace.length>at?trace.at(-1)[1]:scope.get(node.presence).type;
        const inner=new Map(scope);
        bind(inner,node.bind,item(valueType));
        put('if let Some('+node.bind+')='+expr+'{');
        const present=child(node.branch,inner,'present');
        assert.ok(present.closed||present.live===live,'optional effect escapes');
        put('}');
      }else if(owns(node,'project')){
        exact('project bind missing');
        const expr=evaluate(node.project);
        const type=item(trace.length>at?trace.at(-1)[1]:scope.get(node.project).type);
        put('let Some('+identifier(node.bind)+')='+expr+' else {');
        const absent=child(node.missing,scope,'missing');
        assert.ok(absent.closed,'unresolved absence');
        put('};');
        bind(scope,node.bind,type);
      }else if(owns(node,'defined')){
        exact('defined');
        const symbol=identifier(node.defined);
        const variable=scope.get(symbol);
        assert.ok(variable,'missing optional value');
        assert.equal(variable.type,result,'incompatible short circuit');
        assert.equal(live,authority,'unsettled short circuit');
        needed.add(variable.binding??symbol);
        scope.delete(symbol);
        bind(scope,symbol,item(variable.type));
        observations++;
        put('let '+symbol+'='+symbol+'?;');
      }else if(owns(node,'transform')){
        exact('transform coordinate result');
        const origin=scope.get(node.transform);
        assert.ok(origin&&origin.type.startsWith('list:'),'expected ordered collection');
        const inner=new Map(scope),type=origin.type.slice('list:'.length);
        const k=node.coordinate;
        bind(inner,k,type);
        writable(node.transform);
        needed.add(origin.binding??node.transform);
        const expression=term(node.result,inner,indent+tab,type);
        assert.ok(trace.slice(at).every(([op])=>!owns(transitions,op)),'effect in pointwise projection');
        put('for '+k+' in &mut '+node.transform+'{');
        put(tab+'*'+k+'='+expression.text);
        put('}');
      }else if(owns(node,'iterate')){
        exact('iterate bind body');
        const variable=scope.get(node.iterate);
        assert.ok(variable&&variable.type.startsWith('optional:'),'missing iteration carrier');
        const types=variable.type.slice('optional:'.length).split(',');
        assert.ok(Array.isArray(node.bind)&&node.bind.length===types.length);
        assert.ok(!node.bind.includes(node.iterate)&&new Set(node.bind).size===types.length);
        const inner=new Map(scope);
        node.bind.forEach((slot,i)=>{
          // A pattern can shadow an outer binding only within this iteration.
          inner.delete(slot);
          bind(inner,slot,types[i]);
        });
        const slots=node.bind.join(',');
        const input=evaluate(node.iterate,variable.type);
        put('while let Some('+(types.length===1?slots:'('+slots+')')+')='+input+'{');
        const body=child(node.body,inner,'each',{mode:live,carrier:node.iterate});
        assert.ok(!body.closed&&body.live===live,'unsettled iteration');
        const update=get(node.body.nodes,node.body.root);
        assert.equal(update.update,node.iterate,'unresolved iteration successor');
        put('}');
      }else if(owns(node,'leave')){
        exact('leave');
        assert.ok(defer?.carrier&&node.leave===defer.carrier,'unbound iteration exit');
        put('break'+(path.at(-2)==='missing'?'':';'));
        exit(defer.mode);
      }else if(owns(node,'recurrence')){
        exact('recurrence');
        put('loop {');
        const baseline=observations;
        const body=child(node.recurrence,scope,'body',{mode:live});
        assert.ok(observations>baseline,'recurrence without an observation');
        assert.ok(body.closed,'missing recurrence boundary');
        put('}');
        closed=true;
      }else if(owns(node,'again')){
        exact('again');
        assert.ok(defer!==null&&!defer.carrier&&['direct','join'].includes(node.again),'unbound feedback');
        if(node.again==='direct')put('continue;');
        else assert.equal(path.at(-2),'body','implicit feedback outside loop join');
        exit(defer.mode);
      }else{
        exact('observe');
        const observation=evaluate(node.observe,result);
        observations++;
        put(unit.length===1?observation:'return '+observation+';');
        exit(authority);
      }
      path.pop();
      const id=unit.join('.');
      events.push([id,prior,from,live,closed]);
      assert.ok(!units.has(id),'ambiguous region identity');
      units.add(id);
    }
    return {live,closed,lines};
  }
  const block=emit(graph,env,authority,tab+tab,null,[]);
  assert.ok(block.closed,'missing observation');
  for(const name of locals)assert.ok(needed.has(name),'unobserved binding '+name.description);
  return {source:block.lines.map(line=>typeof line==='function'?line():line).join('\n'),events,trace};
}
