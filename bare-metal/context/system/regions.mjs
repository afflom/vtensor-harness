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
export function regions(graph,parameters,result,abi,transitions,authority,settlement=authority,exactInputs=false){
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
  // Optional products can bind a borrowed element and the remainder of
  // a collection without constructing a temporary product in memory.
  function optional(scope,names,type){
    if(!Array.isArray(names)){
      bind(scope,names,item(type));
      return names;
    }
    assert.ok(type.startsWith('optional:'));
    const fields=type.slice('optional:'.length).split(',');
    assert.ok(fields.length>1&&fields.length===names.length,'wrong optional product');
    return '('+fields.map((field,i)=>{
      const borrow=field.startsWith('&');
      bind(scope,names[i],borrow?field.slice(1):field);
      return (borrow?'&':'')+names[i];
    }).join(',')+')';
  }
  function emit(region,source,entry,indent,defer,path){
    const scope=new Map(source),lines=[];
    let live=entry,closed=false;
    const put=text=>lines.push(typeof text==='function'?()=>indent+text():indent+text);
    function evaluate(node,want){
      const start=trace.length;
      const v=term(node,scope,indent,want);
      for(const [action] of trace.slice(start)){
        if(abi[action]?.[2]==='propagate'){
          assert.ok(result.startsWith('optional:')&&live===settlement,'unsettled absence');
        }
        if(abi[action]?.[2]==='checkedResult'){
          assert.equal(live,authority,'unsettled fallible call');
          assert.equal(result,'result:failure','unhandled error domain');
        }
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
        if(owns(node,'demand')){
          exact('value outputs demand');
          const {port,bind:slot,inputs,captures,graph}=node.demand;
          check(node.demand,'port bind inputs captures graph');
          const [arguments_,type,form]=get(abi,port);
          assert.equal(form,'demand','unadmitted nested demand');
          assert.ok(Array.isArray(inputs)&&Array.isArray(captures));
          const params=arguments_.split(' ');
          assert.equal(inputs.length,params.length);
          const names=[...inputs,...captures].map(identifier);
          assert.equal(names.length,new Set(names).size,'ambiguous dependency');
          const argumentsByName=Object.fromEntries(inputs.map((v,i)=>[v,params[i]]));
          for(const capture of captures){
            assert.ok(scope.has(capture),'unknown captured operand');
            argumentsByName[capture]=scope.get(capture).type;
            needed.add(scope.get(capture).binding??capture);
          }
          // Resolve only from declared inputs. A child must return its
          // capabilities before its result can reach the parent operation.
          const nested=regions(graph,argumentsByName,type,abi,transitions,live,live,true);
          const invocation=get(abi,node.value[0]);
          const arg=invocation[0].split(' ').indexOf('demand:'+port);
          assert.ok(arg>=0&&node.value[arg+1]===slot,'unbound demand port');
          assert.ok(!scope.has(identifier(slot)),'duplicate demand');
          scope.set(slot,{type:'demand:'+port,text:'|'+inputs.join(',')+'|{\n'+
            nested.source.split('\n').map(line=>indent+tab+line.trimStart()).join('\n')+'\n'+indent+'}'});
          trace.push([port,type,nested.trace,nested.events]);
        }else if(owns(node,'rebind')){
          exact('value outputs rebind');
          assert.equal(node.rebind,true);
          assert.equal(node.outputs.length,1);
          assert.ok(scope.has(node.outputs[0]),'unbound replacement');
        }else exact('value outputs');
        assert.ok(Array.isArray(node.outputs));
        const expression=evaluate(node.value);
        if(owns(node,'demand'))scope.delete(node.demand.bind);
        const type=trace.length>at?trace.at(-1)[1]:scope.get(node.value).type;
        if(!node.outputs.length){
          assert.equal(type,'effect','unobserved value');
          put(expression+';');
        }else{
          const names=node.outputs,types=type.split(' ');
          assert.equal(types.length,names.length);
          assert.ok(!types.includes('effect')&&names.some(Boolean));
          if(node.rebind)scope.delete(names[0]);
          const slots=names.map((name,i)=>name===null?null:bind(scope,name,types[i]));
          const pattern=Array.isArray(node.value)&&abi[node.value[0]]?.[6];
          put(()=>{
            const bindings=names.map((n,i)=>n===null?'_':(mutable.has(slots[i])?'mut ':'')+n);
            if(pattern==='array')return 'let ['+bindings.join(',')+']='+expression+';';
            if(pattern){
              const [record,...keys]=pattern;
              assert.equal(keys.length,names.length);
              const fields=keys.map((k,i)=>k===names[i]?bindings[i]:k+':'+bindings[i]);
              return 'let '+record+'{'+fields.join(',')+'}='+expression+';';
            }
            return 'let '+(bindings.length===1?bindings[0]:'('+bindings.join(',')+')')+'='+expression+';';
          });
        }
      }else if(owns(node,'each')){
        exact('each bind body');
        const domain=evaluate(node.each);
        assert.equal(live,from,'effectful iterator');
        const type=trace.length>at?trace.at(-1)[1]:scope.get(node.each).type;
        assert.ok(type.startsWith('each:'),'unbounded iteration');
        const types=type.slice(5).split(',');
        const inner=new Map(scope);
        assert.ok(Array.isArray(node.bind)&&types.length===node.bind.length);
        const names=node.bind.map((sym,i)=>{
          if(sym===null)return '_';
          const ref=types[i].startsWith('&');
          bind(inner,sym,ref?types[i].slice(1):types[i]);
          return (ref?'&':'')+sym;
        });
        put('for '+(names.length===1?names[0]:'('+names.join(',')+')')+' in '+domain+'{');
        const body=child(node.body,inner,'each');
        assert.ok(!body.closed&&body.live===live,'iteration does not restore authority');
        put('}');
      }else if(owns(node,'partition')){
        // Exhaustive value elimination. Payload binders live only inside
        // their own arm and no arm may return a different capability.
        exact('partition variants bind type');
        const value=evaluate(node.partition);
        assert.equal(from,live);
        const type=trace.length>at?trace.at(-1)[1]:scope.get(node.partition).type;
        const [input,out,form,tags]=get(abi,type);
        assert.deepEqual([input,out,form],['',type,'sum']);
        const remaining=new Set(Object.keys(tags));
        put('let '+identifier(node.bind)+'=match '+value+'{');
        for(const arm of node.variants){
          check(arm,'tag bind body');
          assert.ok(remaining.delete(arm.tag),'undeclared or repeated variant');
          const [tag,payload]=tags[arm.tag];
          assert.ok(Array.isArray(tags[arm.tag])&&payload);
          const inner=new Map(scope);
          if(arm.bind!==null)bind(inner,arm.bind,payload);
          const label=tab+tag+'('+(arm.bind??'_')+')=>';
          const branch=emit(arm.body,inner,live,indent+tab+tab,{yield:node.type,mode:live},path.concat(arm.tag));
          assert.ok(branch.yielded,'missing branch value');
          if(branch.lines.length===1)put(label+branch.lines[0].trim()+',');
          else{
            put(label+'{');
            lines.push(...branch.lines);
            put(tab+'},');
          }
        }
        assert.equal(remaining.size,0,'missing variant');
        put('};');
        bind(scope,node.bind,node.type);
      }else if(owns(node,'withdraw')){
        // Observe the minimum element before removing it. The guard may
        // pin the entire suffix. Otherwise one element must be consumed
        // and the body cannot replenish the ordered source.
        exact('withdraw while bind until body');
        const condition=evaluate(node.while,'flag');
        const markReceiver=trace.length;
        const receiver=evaluate(node.withdraw);
        const type=trace.length>markReceiver?trace.at(-1)[1]:scope.get(node.withdraw).type;
        assert.ok(trace.slice(markReceiver).every(([op])=>abi[op]?.[2]==='field'),'unstable ordered receiver');
        const [signature,,form,first,pop,fields]=get(abi,type);
        assert.ok(!signature&&form==='ordered'&&from===live,'unbounded withdrawal');
        assert.ok(Array.isArray(node.bind)&&node.bind.length===fields.length);
        const inner=new Map(scope);
        const pattern=node.bind.map((sym,i)=>{
          if(sym===null)return '_';
          bind(inner,sym,fields[i]);
          return sym;
        });
        if(typeof node.withdraw==='string')writable(node.withdraw);
        const start=trace.length;
        const pinned=term(node.until,inner,indent+tab,'flag');
        assert.ok(trace.slice(start).every(([op,output])=>!owns(transitions,op)&&output!==type),'effectful barrier');
        put('while '+condition+'{');
        put(tab+'let &('+pattern.join(',')+')='+receiver+'.'+first+'().unwrap();');
        put(tab+'if '+pinned.text+'{');
        put(tab+tab+'break;');
        put(tab+'}');
        put(tab+receiver+'.'+pop+'();');
        const mark=trace.length;
        const body=child(node.body,inner,'consume');
        assert.ok(!body.closed&&live===body.live,'unsettled withdrawal');
        assert.ok(trace.slice(mark).every(([,output])=>output!==type),'ordered source escaped');
        put('}');
      }else if(owns(node,'drain')){
        // The target removes one element before entering the body.
        // The remainder is inaccessible to that body, preventing refill.
        exact('drain while bind body');
        const guard=evaluate(node.while,'flag');
        assert.equal(live,from);
        const source=get(abi,scope.get(identifier(node.drain))?.type);
        const [sig,out,form,wrapper,types]=source;
        assert.equal(form,'queue');
        assert.ok(!sig&&Array.isArray(types)&&Array.isArray(node.bind));
        assert.equal(node.bind.length,types.length);
        const heap=evaluate(node.drain,out);
        writable(node.drain);
        const inner=new Map(scope);
        inner.delete(node.drain);
        const names=node.bind.map((sym,i)=>{
          if(sym===null)return '_';
          bind(inner,sym,types[i]);
          return sym;
        });
        const pattern=names.length===1?names[0]:'('+names.join(',')+')';
        put('while '+guard+'{');
        put(tab+'let '+(wrapper?wrapper+'('+pattern+')':pattern)+'='+heap+'.pop().unwrap();');
        const body=child(node.body,inner,'consume');
        assert.ok(!body.closed&&body.live===live,'unsettled withdrawal');
        put('}');
      }else if(owns(node,'finish')){
        exact('finish');
        assert.equal(result,'effect');
        assert.equal(node.finish,true);
        assert.ok(!defer,'early settlement');
        if(unit.length!==1)put('return;');
        observations++;
        exit(settlement);
      }else if(owns(node,'cases')){
        exact('cases variants');
        const value=evaluate(node.cases);
        const type=trace.length>at?trace.at(-1)[1]:scope.get(node.cases).type;
        const [input,out,form,tags]=get(abi,type);
        assert.deepEqual([input,out,form],['',type,'sum']);
        const remaining=new Set(Object.keys(tags));
        put('match '+value+'{');
        for(const arm of node.variants){
          check(arm,'tags effect');
          assert.ok(Array.isArray(arm.tags)&&arm.tags.length);
          const patterns=arm.tags.map(tag=>{
            assert.ok(remaining.delete(tag),'undeclared or repeated variant');
            return tags[tag]+'(_)';
          });
          put(tab+patterns.join('|')+'=>'+evaluate(arm.effect,'effect')+',');
          assert.equal(live,from,'variant changes authority');
        }
        assert.equal(remaining.size,0,'missing variant');
        put('}');
      }else if(owns(node,'join')){
        exact('join bind type yes no');
        const guard=evaluate(node.join,'flag');
        assert.equal(from,live);
        const result={yield:node.type,mode:live};
        put('let '+identifier(node.bind)+'=if '+guard+'{');
        const yes=child(node.yes,scope,'yes',result);
        put('}else{');
        const no=child(node.no,scope,'no',result);
        assert.ok(yes.yielded&&no.yielded,'missing branch value');
        put('};');
        bind(scope,node.bind,node.type);
      }else if(owns(node,'yield')){
        exact('yield');
        assert.ok(defer?.yield&&key===region.root,'unbound branch value');
        put(evaluate(node.yield,defer.yield));
        exit(defer.mode);
      }else if(owns(node,'wire')){
        exact('wire input bind consume output');
        // One immutable, initialized contiguous vector. Its byte extent
        // and address must come from the same lexical binding. Native
        // order can borrow the source. Opposite order needs conversion.
        const {element,order}=node.wire;
        check(node.wire,'element order');
        assert.ok(['f32','f64','u16','u32','u64','i16','i32','i64'].includes(element));
        assert.ok(['little','big'].includes(order));
        const src=evaluate(identifier(node.input),'vector:'+element);
        const out=identifier(node.bind);
        bind(scope,out,'wire:'+order);
        const other=order==='little'?'big':'little';
        const convert=order==='little'?'to_le_bytes':'to_be_bytes';
        put('#[cfg(target_endian="'+order+'")]');
        // SAFETY: typed primitive vectors have no padding. This shared
        // borrow ends inside the source scope. The pointer and extent
        // originate from the same immutable value, including length zero.
        put('let '+out+'=unsafe {core::slice::from_raw_parts('+
          src+'.as_ptr().cast::<u8>(),core::mem::size_of_val('+src+'.as_slice()))};');
        put('#[cfg(target_endian="'+other+'")]');
        put('let '+out+':Vec<u8> ='+src+'.iter().flat_map(|v|v.'+convert+'()).collect();');
        trace.push(['wire','wire:'+order,element]);
        // No wire value can escape, be retained, or reach another
        // operation after a move or mutation of its backing vector.
        const sink=get(abi,node.consume);
        assert.equal(sink[2],'digest','unowned byte view');
        const value=evaluate([node.consume,out],sink[1]);
        scope.delete(out);
        bind(scope,node.output,sink[1]);
        put('let '+node.output+'='+value+';');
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
        exact(owns(node,'absent')?'presence bind branch absent':'presence bind branch');
        const expr=evaluate(node.presence);
        const valueType=trace.length>at?trace.at(-1)[1]:scope.get(node.presence).type;
        const inner=new Map(scope);
        const pattern=optional(inner,node.bind,valueType);
        put('if let Some('+pattern+')='+expr+'{');
        const present=child(node.branch,inner,'present');
        assert.ok(present.closed||present.live===live,'optional effect escapes');
        if(owns(node,'absent')){
          put('}else{');
          const absent=child(node.absent,scope,'absent');
          assert.ok(absent.closed||absent.live===live,'absent effect escapes');
          closed=present.closed&&absent.closed;
        }
        put('}');
      }else if(owns(node,'project')){
        exact('project bind missing');
        const expr=evaluate(node.project);
        const inner=new Map(scope);
        const pattern=optional(inner,node.bind,trace.length>at?trace.at(-1)[1]:scope.get(node.project).type);
        put('let Some('+pattern+')='+expr+' else {');
        const absent=child(node.missing,scope,'missing');
        assert.ok(absent.closed,'unresolved absence');
        put('};');
        for(const [key,value] of inner)scope.set(key,value);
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
        put(unit.length===1?observation+(result==='effect'?';':''):'return '+observation+';');
        exit(settlement);
      }
      path.pop();
      const id=unit.join('.');
      events.push([id,prior,from,live,closed]);
      assert.ok(!units.has(id),'ambiguous region identity');
      units.add(id);
    }
    return {live,closed,lines,yielded:owns(region.nodes[region.root],'yield')};
  }
  const block=emit(graph,env,authority,tab+tab,null,[]);
  assert.ok(block.closed,'missing observation');
  if(exactInputs)for(const key of env.keys())assert.ok(needed.has(key),'undemanded operand '+key);
  for(const name of locals)assert.ok(needed.has(name),'unobserved binding '+name.description);
  return {source:block.lines.map(line=>typeof line==='function'?line():line).join('\n'),events,trace};
}
