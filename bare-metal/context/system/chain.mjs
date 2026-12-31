// Ordered effect products and indexed folds. Arguments are typed terms,
// never target text. Names denote lexical SSA slots. A carry has one
// initial definition, one update per element and one result after the fold.
import assert from 'node:assert/strict';

const exact=(a,b)=>assert.deepEqual(Object.keys(a).sort(),b.split(' ').sort(),'unexpected relation');
export const identifier=x=>{
  assert.equal(typeof x,'string');
  assert.match(x,/^[a-z][a-z_0-9]*$/);
  assert.ok(!['self','super','crate','true','false','mut','ref','type','fn','if','else',
    'for','while','loop','match','let','return','move','as','in','use','mod','pub','unsafe',
    'struct','impl','static','await','async','dyn','extern','where','union','trait','enum',
    'const','continue','break','yield','do','abstract','become','box','final','macro','override',
    'priv','typeof','unsized','virtual','try'].includes(x),'reserved name');
  return x;
};
const value=(type,text)=>({type,text});
const text=v=>v.text;
const args=xs=>xs.map(text).join(',');
const tab='    ';

export function terms(abi,used,trace){
  function term(node,env,space,expected){
    if(typeof node==='string'){
      const item=env.get(node);
      assert.ok(item,'unresolved dependency '+node);
      if(expected)assert.equal(item.type,expected,'invalid operand '+node);
      used.add(item.binding??node);
      return item;
    }
    assert.ok(Array.isArray(node)&&node.length,'missing term');
    const [op,...inputs]=node;
    assert.equal(typeof op,'string');
    const get=(i,type,depth=space)=>term(inputs[i],env,depth,type);
    function done(type,source){
      if(expected)assert.equal(type,expected,'invalid result '+op);
      trace.push([op,type]);
      return value(type,source);
    }
    if(op==='select'){
      assert.equal(inputs.length,3);
      const test=get(0,'flag'),a=get(1,expected,space+tab),b=get(2,a.type,space+tab);
      assert.ok(!['effect','domain'].includes(a.type));
      function braces(v){
        if(v.type==='extent'||v.text.endsWith('::new()'))return '{'+v.text+'}';
        if(v.type==='prefix')return '{ '+v.text+' }';
        return '{\n'+space+tab+v.text+'\n'+space+'}';
      }
      const join=braces(a).includes('\n')?'else':' else ';
      return done(a.type,'if '+test.text+(test.text.endsWith(')')?'':' ')+braces(a)+join+braces(b));
    }
    if(op==='same'||op==='equal'){
      assert.equal(inputs.length,2);
      const a=get(0),b=get(1,a.type);
      assert.ok(['extent','prefix','flag','token'].includes(a.type),'incomparable operands');
      return op==='same'?done('effect','assert_eq!('+args([a,b])+')'):done('flag',a.text+'=='+b.text);
    }
    if(op==='when'){
      assert.ok([2,3].includes(inputs.length));
      const test=get(0,'flag'),yes=get(1,'effect');
      const no=inputs.length===3?'\n'+space+'else { '+get(2,'effect').text+'; }':'';
      return done('branch','if '+test.text+' { '+yes.text+'; }'+no);
    }
    if(op==='product'){
      const xs=inputs.map((_,i)=>get(i));
      assert.ok(xs.length>1&&xs.every(x=>!['effect','branch','domain'].includes(x.type)));
      return done(xs.map(x=>x.type).join(' '),'('+args(xs)+')');
    }
    assert.ok(Object.hasOwn(abi,op),'unresolved primitive '+op);
    const [signature,output,form,name,fields]=abi[op];
    // A function value has one typed body. Its formal product can
    // destructure a single value or introduce independent arguments.
    if(form==='lambda'){
      assert.equal(inputs.length,2);
      const [names,body]=inputs;
      const params=signature?signature.split(' '):[],local=new Map(env),slots=[];
      assert.ok(Array.isArray(names)&&names.length===params.length);
      const bindings=names.map((n,i)=>{
        if(n===null)return '_';
        identifier(n);
        assert.ok(!local.has(n),'aliased closure input');
        const binding=Symbol(n);
        slots.push(binding);
        local.set(n,{type:params[i],text:n,binding});
        return n;
      }).join(',');
      const expr=term(body,local,space+tab,name);
      for(const slot of slots)assert.ok(used.has(slot),'unused formal');
      const pattern=fields.tuple?'('+bindings+')':bindings;
      return done(output,'|'+pattern+'|'+(fields.block?'{'+expr.text+'}':expr.text));
    }
    const types=signature?signature.split(' '):[];
    assert.equal(inputs.length,types.length,'arity '+op);
    const xs=types.map((type,i)=>get(i,type));
    const [a,b]=xs.map(text),rest=args(xs.slice(1));
    const call='('+args(xs)+')';
    switch(form){
      case 'reverseRange':return done(output,'(1..'+a+').rev()');
      case 'indices':return done(output,'0..'+a+'.len()');
      case 'checkedResult':return done(output,a+'?');
      case 'propagate':return done(output,a+'?');
      case 'view':return done(output,a);
      case 'slice':return done(output,'&'+a+'['+b+'..'+xs[2].text+']');
      case 'not':return done(output,'!'+a);
      case 'someIf':return done(output,a+'.then(||'+b+')');
      case 'collect':return done(output,'('+a+').map(|_|'+b+').collect()');
      case 'group':return done(output,'('+a+')');
      case 'singleton':return done(output,'&['+a+']');
      case 'oneResult':return done(output,a+'.'+name+'('+rest+').pop().unwrap()');
      case 'digest':return done(output,'*'+name+'(&'+a+').as_bytes()');
      case 'array':return done(output,'['+args(xs)+']');
      case 'vector':return done(output,'vec!['+args(xs)+']');
      case 'cast':return done(output,a+' as '+name);
      case 'invoke':return done(output,a+'('+rest+')');
      case 'check':return done(output,'assert!('+a+','+JSON.stringify(name)+','+rest+')');
      case 'unwrap':return done(output,a+'.expect('+JSON.stringify(name)+')');
      case 'tuple':return done(output,call);
      case 'attempt':return done(output,a+'.ok_or('+b+')?');
      case 'head':return done(output,'&'+a+'[..'+b+']');
      case 'pairOption':{
        let slot='v';
        while(env.has(slot))slot+='_';
        return done(output,a+'.map(|'+slot+'|('+b+','+slot+'))');
      }
      case 'tail':return done(output,'&'+a+'['+b+'..]');
      case 'report':return done(output,'report!('+JSON.stringify(name)+','+args(xs)+')');
      case 'nonzero':return done(output,a+'!=0');
      case 'literal':return done(output,name);
      case 'field':return done(output,a+'.'+name);
      case 'method':return done(output,a+'.'+name+'('+rest+')');
      case 'call':return done(output,name+call);
      case 'predicate':return done(output,'assert!('+a+')');
      case 'borrow':return done(output,name+a);
      case 'binary':return done(output,a+name+b);
      case 'at':return done(output,a+'['+b+']');
      case 'checkedCall':return done(output,name+call+'.unwrap()');
      case 'member':return done(output,a+'.'+name+'('+rest+').unwrap()');
      case 'expect':return done(output,a+'.'+name+'('+rest+').expect('+JSON.stringify(fields)+')');
      case 'assign':return done(output,a+name+b);
      case 'macro':return done(output,(fields?'let _=':'')+name+'!'+call);
      case 'record':return done(output,name+'{'+fields.map((f,i)=>f===xs[i].text?f:f+':'+xs[i].text).join(',')+'}');
      case 'exists':return done(output,a+'.iter().any(|s|'+(fields?'':'!')+'s.'+name+')');
      case 'span':return done(output,a+'.iter().enumerate().skip('+b+')');
      case 'zip':return done(output,a+'.iter().zip('+b+')');
      default:assert.fail('unsupported physical form '+form);
    }
  }
  return term;
}

// The target dictionary contains only projections and primitive signatures.
// Every primitive pays for its full ordered argument list. No implicit
// reads, conversions, control flow or implicit last-value selection.
export function chain(graph,parameters,result,abi,indent=''){
  const used=new Set(),locals=new Set(),trace=[];
  const scope=new Map(Object.entries(parameters).map(([key,type])=>[key,value(type,key)]));
  function define(env,key,type){
    identifier(key);
    assert.ok(!env.has(key)&&!locals.has(key)&&!Object.hasOwn(abi,key),'duplicate binding');
    locals.add(key);
    env.set(key,value(type,key));
  }
  const term=terms(abi,used,trace);
  function block(product,env,goal,space,carry){
    exact(product,'edges observe');
    assert.ok(Array.isArray(product.edges));
    const lines=[];
    const put=s=>lines.push(space+s);
    for(const edge of product.edges){
      if(!Array.isArray(edge)){
        exact(edge,'domain bind carry body');
        const view=term(edge.domain,env,space);
        const format=abi[edge.domain[0]];
        assert.ok(['span','zip'].includes(format[2]),'not an ordered domain');
        const slots=view.type.split(' ');
        const inner=new Map(env);
        assert.equal(edge.bind.length,slots.length);
        assert.ok(Array.isArray(edge.bind));
        edge.bind.forEach((key,i)=>define(inner,key,slots[i]));
        let state;
        if(edge.carry!==null){
          assert.ok(Array.isArray(edge.carry)&&edge.carry.length===2,'invalid recurrence');
          const [key,initial]=edge.carry;
          state=term(initial,env,space);
          assert.ok(!['effect','branch'].includes(state.type)&&!state.type.includes(' '));
          define(env,key,state.type);
          inner.set(key,env.get(key));
          put('let mut '+key+'='+state.text+';');
          state=env.get(key);
        }
        let i=0;
        const pattern=format[3].replaceAll('@',()=>edge.bind[i++]);
        assert.equal(i,slots.length);
        put('for '+pattern+' in '+view.text+'{');
        const body=block(edge.body,inner,state?.type??'unit',space+tab,state);
        assert.ok(body,'empty recurrence');
        lines.push(body);
        put('}');
        continue;
      }
      assert.equal(edge.length,2);
      const [names,expression]=edge;
      const out=term(expression,env,space);
      if(names===null){
        assert.ok(['effect','branch'].includes(out.type),'discarded value');
        put(out.text+(out.type==='branch'?'':';'));
      }else{
        const keys=Array.isArray(names)?names:[names];
        const types=out.type.split(' ');
        assert.ok(!types.some(t=>['branch','effect'].includes(t)),'effect as data');
        assert.equal(keys.length,types.length);
        keys.forEach((key,i)=>define(env,key,types[i]));
        put('let '+(keys.length===1?keys[0]:'('+keys.join(',')+')')+'='+out.text+';');
      }
    }
    if(goal==='unit')assert.equal(product.observe,null,'unexpected result');
    else {
      const v=term(product.observe,env,space,goal);
      put(carry?carry.text+'='+v.text+';':v.text);
    }
    return lines.join('\n');
  }
  const source=block(graph,scope,result,indent);
  for(const key of locals)assert.ok(used.has(key),'unobserved binding '+key);
  return {source,trace};
}
