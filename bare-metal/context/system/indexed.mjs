// A finite, ordered fold over symbolic rectangular domains. Every port is
// either a value or a contiguous view. The only destructive operation writes
// the current output coordinate, once, after the entire reduction.
import assert from 'node:assert/strict';

const floats=new Set(['f32','f64']);
const integer=new Set(['i16','i64','i128']);
const types=new Set([...integer,...floats,'i8','s8']);
const binary=new Map([['add','+'],['sub','-'],['mul','*'],['div','/']]);
const widths=new Map([['i8',8],['s8',8],['i16',16],['i64',64],['i128',128],['f32',32],['f64',64]]);
const tuple=xs=>'('+xs.join(',')+',)';
const unique=xs=>assert.ok(Array.isArray(xs)&&new Set(xs).size===xs.length,'duplicate coordinate');
// i8 is a signed observation of a byte extent. s8 is an actual
// signed register view. They have different physical argument types.
const physical=t=>t==='s8'?'i8':t;
const rounding={nearestEven:'roundevenf',nearestAway:'roundf'};
const narrow={binary16:'f16',nearestEvenBfloat:'bf16'};
function row(r,n) { assert.ok(Array.isArray(r)&&r.length===n,'invalid arity'); }

export function indexed(def, capabilities, kappa, {cursor=false}={}) {
  const {ports,axes,outer,reduce,write,state,result,nonempty=[]}=def;
  assert.deepEqual(Object.keys(def).filter(k=>k!=='nonempty').sort(),['axes','outer','ports','reduce','result','state','write']);
  assert.ok(ports.length && [ports,axes,outer,reduce,write,state].every(Array.isArray));
  // A cursor observes a single rank-one coordinate. Its ports have
  // already been unified by the consumer graph at this call site.
  if(cursor){
    assert.equal(axes.length,1);
    assert.equal(axes[0][1].length,1);
    assert.ok(ports.every(([,t,m,s])=>t==='i8'&&m==='read'&&s.length===1&&s[0]===axes[0][0]));
    assert.ok(!(outer.length+write.length));
  }
  const phases=new Map();
  const scope=new Map(), dims=new Map(), params=[], statements=[], bindings=[];
  const refs=new Set(), carryEdges=new Map();
  let dependencies;
  const define=(name,value)=>{
    assert.ok(typeof name==='string' && name.length && !scope.has(name),'duplicate binding');
    scope.set(name,value);
  };
  const get=name=>{
    assert.ok(scope.has(name),'unbound dependency');
    refs.add(name);
    return scope.get(name);
  };
  const view=name=>{
    const p=get(name);
    assert.ok(p.shape?.length,'expected extent');
    return p;
  };
  let target;
  for(const [i,p] of ports.entries()) {
    row(p,4);
    const [name,type,mode,shape]=p, id='p'+i;
    assert.ok(types.has(type)&&capabilities.includes(type),'unsupported precision');
    assert.ok(['read','value','write','update','atomic'].includes(mode),'unsupported effect');
    assert.ok((mode==='value')===(shape.length===0),'invalid view rank');
    unique(shape);
    const mutable=['write','update'].includes(mode);
    const atomic=mode==='atomic';
    assert.ok(!atomic || (type==='i64' && capabilities.includes('relaxed-load')),'unsupported atomic view');
    assert.ok(type!=='i8'||mode==='read','invalid byte view');
    const rust=atomic?'core::sync::atomic::AtomicI64':type==='i8'?'u8':physical(type);
    params.push(id+':'+(shape.length?'&'+(mutable?'mut ':'')+'['+rust+']':rust));
    const port={id,type,mode,shape};
    define(name,port);
    if(mutable) {
      assert.ok(!target,'multiple mutable owners');
      target=port;
      assert.deepEqual(shape,[...outer,...write],'non-injective output');
    }
  }
  unique([...outer,...reduce]);
  unique([...outer,...write]);
  assert.ok(target || !(outer.length+write.length),'unobserved domain');
  assert.equal(!!state.length,!!reduce.length,'missing ordered reduction');
  const guard=test=>statements.push('if '+test+' {return None;}');
  for(const [i,a] of axes.entries()) {
    row(a,2);
    const [key,extent]=a, id='n'+i;
    assert.ok(typeof key==='string' && !dims.has(key),'duplicate axis');
    assert.ok(ports.some(p=>p[3].includes(key)),'undemanded axis');
    const [src,divisor]=extent;
    row(extent,divisor===undefined?1:2);
    const size=view(src).id+'.len()'+(divisor===undefined?'':'.checked_div('+view(divisor).id+'.len())?');
    dims.set(key,{size:id,index:'j'+i});
    statements.push('let '+id+'='+size+';');
  }
  function axis(key) {
    assert.ok(dims.has(key),'unbound axis');
    return dims.get(key);
  }
  unique(nonempty);
  for(const key of nonempty)guard(axis(key).size+'==0');
  for(const {shape,id} of scope.values()) if(shape.length) {
    const size=shape.map(k=>axis(k).size).reduce((a,b)=>a+'.checked_mul('+b+')?');
    if(!axes.some(([k,e])=>shape.length===1&&shape[0]===k&&e.length===1&&scope.get(e[0]).id===id))guard(id+'.len()!='+size);
  }
  const offset=p=>p.shape.slice(1).map(axis).reduce((a,b)=>'('+a+')*'+b.size+'+'+b.index,axis(p.shape[0]).index);
  const loop=keys=>keys.map(k=>'for '+axis(k).index+' in 0..'+axis(k).size+' {').join('\n');
  // Build typed expression DAGs. Memoization is scoped to a single phase
  // and state version. Move loop-invariant terms outside the innermost loops.
  function phase(keys,expressions,{carry=false,store=false}={}) {
    const levels=Array.from({length:keys.length+1},()=>[]);
    const memo=new Map();
    const depth=k=>{
      const i=keys.indexOf(k);
      assert.ok(i>=0 || outer.includes(k),'coordinate outside domain');
      return i+1;
    };
    function term(expr) {
      if(typeof expr==='string') {
        const p=get(expr);
        if(p.mode==='carry') {
          dependencies.add(expr);
          assert.ok(carry||store,'uninitialized state');
          return {type:p.type,id:p.id,d:carry?keys.length:0};
        }
        assert.ok(p.mode!=='write' && (p.mode!=='update'||store),'invalid ownership');
        if(cursor){
          assert.ok(carry&&depth(p.shape[0])===1,'read outside current sample');
          return {type:p.type,id:'sample as i8',d:1};
        }
        const index=p.shape.length?'['+offset(p)+']':'';
        const load=p.mode==='atomic'?'.load(core::sync::atomic::Ordering::Relaxed)':p.type==='i8'?' as i8':'';
        return {type:p.type,id:p.id+index+load,d:Math.max(0,...p.shape.map(depth))};
      }
      assert.ok(Array.isArray(expr),'invalid expression');
      const [op,...args]=expr;
      assert.equal(typeof op,'string','invalid operation');
      if(op==='zero'||op==='one') {
        row(args,1);
        assert.ok(capabilities.includes(args[0])&&types.has(args[0]),'unsupported zero');
        return {id:(op==='one'?'1':'0')+physical(args[0]),type:args[0],d:0};
      }
      if(op==='extent') {
        row(args,1);
        assert.ok(capabilities.includes('i128'),'unsupported extent precision');
        return {id:axis(args[0]).size+' as i128',type:'i128',d:0};
      }
      const children=args.map(term), [a,b]=children;
      const key=JSON.stringify([op,...children.map(c=>c.id)]);
      if(memo.has(key)) return memo.get(key);
      let type=a?.type, rhs;
      if(binary.has(op)) {
        row(args,2);
        assert.ok(type===b.type && (integer.has(type)||floats.has(type)),'incompatible precision');
        rhs=integer.has(type)?'('+a.id+').checked_'+op+'('+b.id+')?':a.id+binary.get(op)+b.id;
      } else if(op==='chooseGreater') {
        row(args,4);
        assert.ok(capabilities.includes(op)&&floats.has(type)&&b.type===type&&
          children[2].type===children[3].type,'invalid conditional observation');
        type=children[2].type;
        rhs='if '+a.id+'>'+b.id+'{'+children[2].id+'}else{'+children[3].id+'}';
      } else {
        row(args,1);
        if(Object.hasOwn(rounding,op)) {
          assert.ok(type==='f32'&&capabilities.includes(op)&&capabilities.includes('s8'),
            'ungranted signed conversion');
          type='s8';
          rhs='if '+a.id+'.abs()<=-(i8::MIN as f32){libm::'+rounding[op]+'('+a.id+') as i8}else{return None;}';
        } else if(Object.hasOwn(narrow,op)||op==='finite'||op==='abs') {
          assert.ok(type==='f32'&&capabilities.includes(op),'ungranted scalar conversion');
          const value=op==='abs'?a.id+'.abs()':op==='finite'?a.id:
            'half::'+narrow[op]+'::from_f32('+a.id+').to_f32()';
          rhs='{let value='+value+';if !value.is_finite(){return None;}value}';
        } else if(op==='sigmoid'||op==='inverse_root') {
          assert.ok(type==='f32'&&capabilities.includes(op),'ungranted numerical primitive');
          rhs=op+'('+a.id+')?';
        } else if(op==='nonnegative') {
          assert.ok(floats.has(type),'invalid guard');
          rhs='if '+a.id+'>=0.0 && '+a.id+'.is_finite(){'+a.id+'}else{return None;}';
        } else {
          assert.ok(op.startsWith('as_') && types.has(op.slice(3)),'unknown numerical operation');
          type=op.slice(3);
          assert.ok(capabilities.includes(type) && (floats.has(type) ||
            (integer.has(type)&&!floats.has(a.type)&&widths.get(a.type)<widths.get(type))),'invalid precision conversion');
          rhs=a.id+' as '+type;
        }
      }
      const d=Math.max(...children.map(c=>c.d));
      const id='v'+bindings.length;
      bindings.push(key);
      levels[d].push('let '+id+':'+physical(type)+'='+rhs+';');
      const value={type,id,d};
      memo.set(key,value);
      return value;
    }
    const values=expressions.map((expr,i)=>{
      dependencies=new Set();
      const value=term(expr);
      if(carry||store)carryEdges.set(store?null:state[i][0],dependencies);
      return value;
    });
    if(cursor)phases.set(carry?'next':store?'finish':'seed',{
      bindings:levels.flat(),result:values.map(v=>v.id)
    });
    levels.forEach((list,i)=>{
      if(i) statements.push(loop([keys[i-1]]));
      statements.push(...list);
    });
    return values;
  }
  statements.push(loop(outer));
  if(state.length) {
    state.forEach(s=>row(s,4));
    const seeds=phase([],state.map(s=>s[2]));
    const vars=state.map(([name,type],i)=>{
      assert.equal(seeds[i].type,type,'seed precision');
      const id='s'+i;
      define(name,{id,type,mode:'carry'});
      statements.push('let mut '+id+'='+seeds[i].id+';');
      return id;
    });
    const update=phase(reduce,state.map(s=>s[3]),{carry:true});
    update.forEach(({type},i)=>assert.equal(type,state[i][1],'recurrence precision'));
    statements.push(tuple(vars)+'='+tuple(update.map(v=>v.id))+';','}'.repeat(reduce.length));
  }
  const [out]=phase(write,[result],{store:true});
  const live=new Set([null]);
  for(const key of live)for(const dep of carryEdges.get(key))live.add(dep);
  assert.equal(live.size,state.length+1,'unobserved recurrence');
  if(target) {
    assert.equal(out.type,target.type,'output precision');
    if(floats.has(out.type)) guard('!('+out.id+').is_finite()');
    statements.push(target.id+'['+offset(target)+']='+out.id+';','}'.repeat(write.length+outer.length));
  }
  for(const [name,p] of scope) assert.ok(p.mode==='write'||refs.has(name),'unused operand');
  assert.ok(out.type!=='i8','byte output requires explicit widening');
  const type=target?'()':physical(out.type);
  statements.push('Some('+(target?'()':out.id)+')');
  // Only positional identifiers reach the target. Serialize declared shapes,
  // ordinal axis bindings and expression dependencies independently of Rust.
  const canonical=e=>typeof e==='string'?scope.get(e).id:
    e[0]==='extent'?[e[0],axis(e[1]).size]:['one','zero'].includes(e[0])?e:[e[0],...e.slice(1).map(canonical)];
  const coordinates=xs=>xs.map(k=>axis(k).size);
  const law=['ordered-fold-v1',ports.map(([,t,m,s])=>[t,m,coordinates(s)]),
    axes.map(([,sources])=>sources.map(n=>scope.get(n).id)),...[outer,reduce,write,nonempty].map(coordinates),
    state.map(([,t,a,b])=>[t,canonical(a),canonical(b)]),canonical(result)];
  const identity=kappa(Buffer.from(JSON.stringify(law)));
  assert.match(identity,/^blake3:[a-f0-9]{64}$/);
  const symbol='fold_'+identity.slice(7);
  if(cursor){
    const step=state.length>0;
    const pack=items=>items.length?tuple(items):'()';
    const shape=pack(state.map(([,t])=>physical(t)));
    const carry=pack(state.map(([k])=>scope.get(k).id));
    const parts=[];
    // Lower the same typed phase expressions through three boundaries.
    // A single simultaneous tuple update preserves reads of the old state.
    for(const [name,{bindings,result}] of phases){
      const params=['n0:usize'];
      const body=[];
      if(name!=='seed'&&step){
        params.push('state:'+shape);
        body.push('let '+carry+'=state;');
      }
      if(name==='next')params.push('sample:u8');
      if(nonempty.length&&name===(step?'seed':'finish'))body.push('if n0==0{return None;}');
      const terminal=name==='finish';
      parts.push(['fn '+symbol+'_'+name+'('+params.join(',')+')->Option<'+(terminal?type:shape)+'>{',
        ...body,...bindings,'Some('+(terminal?result[0]:pack(result))+')','}'].join('\n'));
    }
    return {identity,source:parts.join('\n'),symbol,type,step};
  }
  const source='pub fn '+symbol+'('+params.join(',')+')->Option<'+type+'>{\n'+statements.join('\n')+'\n}\n';
  return {identity,source,symbol,type};
}
