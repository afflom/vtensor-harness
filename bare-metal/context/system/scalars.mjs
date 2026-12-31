// Typed product and sum elimination over the checked Verdant ABI. Encoded
// words are distinct even when the SDK gives them the same Rust carrier.
import assert from 'node:assert/strict';

const physical=new Map(Object.entries({
  bool:'bool',f32:'f32',f64:'f64',index:'usize',bits:'u64',wide:'u64',
  offset:'u64',segment:'u64',magnitude:'u64',quadrant:'u64',mantissa:'u64',shift:'u64',
  fraction:'u64',square:'u64',reason:'u64'
}));
const rust=t=>{assert.ok(physical.has(t),'unknown scalar domain');return physical.get(t);};
const group=xs=>xs.length===1?xs[0]:'('+xs.join(',')+')';
const arity=(xs,n)=>assert.ok(Array.isArray(xs)&&xs.length===n,'scalar arity');
const keys=(x,fields)=>assert.deepEqual(Object.keys(x).sort(),fields.slice().sort());
const scalarABI={
  reference_log_prepare:[['bits'],[['bits'],[],['reason']],false],
  reference_log_offset:[['bits','bool'],['offset']],
  reference_log_segment:[['offset'],['bits','segment']],
  reference_log_power:[['offset'],['magnitude','wide'],false],
  reference_log_center:[['segment'],['wide','wide'],false],
  circular_prepare:[['bits'],[['bits','bits'],['bool','mantissa','shift']]],
  circular_reduce:[['mantissa','shift'],[['quadrant','bool','fraction']]],
  circular_square:[['fraction'],['square']],
  circular_magnitudes:[['fraction','square'],[['bits','bits']]],
  circular_orient:[['bool','quadrant','bool','bits','bits'],[['bits','bits']]],
  exponential:[['f32'],['f32']]
};
const request=[['bits'],['bits'],['bits','bits','bits']];
const response=[['bits'],['bits'],['bits','bits']];
// Admissible constructors returned by each pinned request. A total case
// split may refuse only impossible variants or an explicit domain error.
const replies=[[0,1],[0,2],[0]];
const conversions={
  encode:['f32','bits','u64::from(','.to_bits())'],
  decode:['bits','f32','f32::from_bits(','.try_into().unwrap())'],
  expand:['wide','f64','f64::from_bits(',')'],
  promote:['f32','f64','f64::from(',')'],
  convert:['magnitude','f64','',' as f64'],
  round:['f64','f32','',' as f32'],
  coordinate:['index','f32','',' as f32'],
  dimension:['index','f64','',' as f64']
};

// Every block ends in a result, a total case analysis or explicit refusal.
// Only ordinal names reach the target. Scope, evaluation order, result types
// and demands survive alpha-renaming. No dynamic instruction interpretation.
function scalarGraph(graph,roots,laws,kappa) {
  const pending=new Set(),resolved=new Map(),code=new Map();
  function compile(name) {
    assert.ok(typeof name==='string'&&Object.hasOwn(graph,name),'unresolved scalar relationship');
    if(resolved.has(name))return resolved.get(name);
    assert.ok(!pending.has(name),'cyclic scalar dependency');
    pending.add(name);
    const def=graph[name];
    keys(def,['ports','result','body']);
    const {ports,result,body}=def;
    assert.ok(Array.isArray(ports)&&Array.isArray(result)&&result.length);
    const all=new Set(),used=new Set(),inputs=[],scope=new Map(),required=[],dependencies=[];
    function bind(env,names,types) {
      arity(names,types.length);
      return names.map((key,i)=>{
        assert.ok(typeof key==='string'&&key.length&&!env.has(key),'duplicate scalar');
        const id='x'+all.size;
        all.add(id);
        env.set(key,{id,type:types[i]});
        return id;
      });
    }
    for(const p of ports) {
      arity(p,2);
      const [key,type]=p;
      const id=bind(scope,[key],[type])[0];
      required.push(id);
      inputs.push(id+':'+rust(type));
    }
    function block(env,rows,refused=false) {
      assert.ok(Array.isArray(rows)&&rows.length,'missing scalar result');
      if(refused)assert.deepEqual(rows,[['refuse']],'unadmitted continuation');
      const lines=[];
      function read(args,types) {
        arity(args,types.length);
        return args.map((key,i)=>{
          assert.ok(env.has(key),'unbound scalar operand');
          const {id,type}=env.get(key);
          assert.equal(type,types[i],'incompatible scalar representation');
          used.add(id);
          return id;
        });
      }
      function call(op,args) {
        assert.ok(typeof op==='string','invalid scalar operation');
        if(Object.hasOwn(conversions,op)){
          const [from,to,left,right]=conversions[op];
          return [[to],left+read(args,[from])[0]+right];
        }
        if(op==='add64'||op==='mul64'){
          return [['f64'],read(args,['f64','f64']).join(op==='add64'?' + ':' * ')];
        }
        if(op==='binary64'){
          arity(args,1);
          assert.ok(typeof args[0]==='string'&&/^[0-9a-f]{16}$/.test(args[0]),'invalid binary64 payload');
          return [['f64'],'f64::from_bits(0x'+args[0]+')'];
        }
        if(op==='flag'){
          arity(args,1);
          assert.equal(typeof args[0],'boolean');
          return [['bool'],String(args[0])];
        }
        if(op.startsWith('apply.')){
          const callee=compile(op.slice('apply.'.length));
          return [callee.result,callee.symbol+'('+read(args,callee.types).join(',')+')'];
        }
        if(op.startsWith('law.')){
          const key=op.slice('law.'.length);
          assert.ok(/^[a-z][a-z_0-9]*$/.test(key)&&Object.hasOwn(laws.functions,key),'unknown arithmetic law');
          const law=laws.functions[key];
          function pure(t) {
            if(!Array.isArray(t))return;
            assert.ok(t[0]!=='softplus','recursive scalar law');
            t.slice(1).forEach(pure);
          }
          pure(law.result);
          dependencies.push([key,law.ports,law.result]);
          const types=laws.functions[key].ports.map(x=>laws.wide[key]?.includes(x)?'f64':'f32');
          return [[laws.wideResults.includes(key)?'f64':'f32'],'law::'+key+'('+read(args,types).join(',')+')'];
        }
        if(op==='softplus'){
          const [tag,...values]=args;
          assert.ok(Number.isSafeInteger(tag)&&tag>=0&&tag<request.length,'invalid sum constructor');
          const fields=read(values,request[tag]);
          return [response,'softplus::run(softplus::Adt0::C'+tag+'('+fields.join(',')+')).unwrap()','softplus::Adt1'];
        }
        assert.ok(Object.hasOwn(scalarABI,op),'unsupported scalar primitive '+op);
        const [types,out,checked=true]=scalarABI[op];
        const path=op==='exponential'?'prism_products::ops::exponential':op+'::run';
        return [out,path+'('+read(args,types).join(',')+')'+(checked?'.unwrap()':''),op+'::Adt0'];
      }
      for(const row of rows.slice(0,-1)){
        assert.ok(Array.isArray(row));
        const [outputs,op,...args]=row;
        const [types,value]=call(op,args);
        assert.ok(!Array.isArray(types[0]),'unresolved sum type');
        const ids=bind(env,outputs,types);
        required.push(...ids);
        lines.push('let '+group(ids)+'='+value+';');
      }
      const term=rows.at(-1);
      assert.ok(Array.isArray(term));
      const [end,...args]=term;
      if(end==='yield')lines.push(group(read(args,result)));
      else if(end==='refuse'){
        assert.ok(refused,'reachable scalar refusal');
        arity(args,0);
        lines.push('panic!("outside admitted scalar domain")');
      } else {
        assert.equal(end,'case','missing scalar observation');
        arity(args,3);
        const [op,params,branches]=args;
        assert.ok(Array.isArray(params));
        const [variants,expr,path]=call(op,params);
        assert.ok(Array.isArray(variants[0]),'expected sum');
        arity(branches,variants.length);
        const arms=branches.map((branch,i)=>{
          arity(branch,2);
          const [names,body]=branch,child=new Map(env);
          const fields=bind(child,names,variants[i]);
          const excluded=op==='softplus'?!replies[params[0]].includes(i):variants[i].includes('reason');
          const text=block(child,body,excluded);
          if(!excluded)required.push(...fields);
          const pattern=fields.map(id=>used.has(id)?id:'_');
          return path+'::C'+i+(fields.length?'('+pattern.join(',')+')':'')+'=>'+text;
        });
        lines.push('match '+expr+'{'+arms.join(',\n')+'}');
      }
      return '{\n'+lines.join('\n')+'\n}';
    }
    const expr=block(scope,body);
    assert.ok(required.every(id=>used.has(id)),'undemanded scalar binding');
    const header='('+inputs.join(',')+')->'+group(result.map(rust));
    const types=ports.map(p=>p[1]);
    const id=kappa(Buffer.from(JSON.stringify([types,result,header,expr,dependencies])));
    assert.match(id,/^blake3:[0-9a-f]{64}$/);
    const symbol='scalar_'+id.slice('blake3:'.length);
    const fn={types,result,symbol};
    pending.delete(name);
    resolved.set(name,fn);
    code.set(symbol,'pub fn '+symbol+header+expr);
    return fn;
  }
  const aliases=[];
  for(const [alias,[name,types,result]] of Object.entries(roots)){
    const fn=compile(name);
    assert.deepEqual([fn.types,fn.result],[types,result],'scalar interface mismatch');
    aliases.push('pub use self::'+fn.symbol+' as '+alias+';');
  }
  assert.equal(resolved.size,Object.keys(graph).length,'unobserved scalar relationship');
  return [...code.values(),...aliases].join('\n')+'\n';
}

// A prefix of each row is a product of disjoint planes. Materialize the
// ordered observation of each scan state once for all consumers at this
// coordinate. The update sees every original lane before any is released.
export function planeScan(spec,graph){
  keys(spec,['seed','invariant','advance','observe','update','order','partition','ownership']);
  assert.equal(spec.order,'ascending');
  assert.equal(spec.partition,'equalContiguous');
  assert.equal(spec.ownership,'exclusive');
  const {seed,invariant,advance,observe,update}=spec;
  for(const name of [seed,invariant,advance,observe,update]){
    assert.ok(typeof name==='string'&&/^[a-z][a-z0-9_]*$/.test(name));
  }
  assert.equal(new Set([seed,invariant,advance,observe,update]).size,5);
  const slots=n=>Array.from({length:n},()=> 'f32');
  const width=name=>{
    assert.ok(Object.hasOwn(graph,name)&&Array.isArray(graph[name].result)&&graph[name].result.length,'missing plane observation');
    return graph[name].result.length;
  };
  const lanes=width(update),features=width(observe);
  const roots={
    seed:[seed,['index'],['f32']],
    invariant:[invariant,['f32','index'],['f32']],
    advance:[advance,slots(2),slots(1)],
    observe:[observe,slots(1),slots(features)],
    update:[update,slots(lanes+features),slots(lanes)]
  };
  const coordinates=slots(lanes).map((_,i)=>'row['+i+'*N+j]');
  const params=slots(features).map((_,i)=>'v'+i);
  const lines=[
    'pub struct Phase<const N:usize>(['+group(slots(features))+';N]);',
    'impl<const N:usize> Phase<N>{',
    'pub fn new(base:f32,position:usize)->Self{',
    'let factor=invariant(base,N*'+lanes+');',
    'Self::at(factor,position)}',
    'pub fn domain(base:f32,positions:core::ops::Range<usize>)->alloc::vec::Vec<Self>{',
    'let factor=invariant(base,N*'+lanes+');',
    'positions.map(|i|Self::at(factor,i)).collect()}',
    'fn at(invariant:f32,position:usize)->Self{',
    'let mut state=seed(position);',
    'Self(core::array::from_fn(|i|{',
    'let value=observe(state);',
    'if i+1<N {state=advance(state,invariant);}',
    'value}))}',
    'pub fn apply(&self,values:&mut [f32],width:usize){',
    'assert!(N>0 && width>=N*'+lanes+' && values.len()%width==0);',
    'for row in values.chunks_exact_mut(width){',
    'for (j,&'+group(params)+') in self.0.iter().enumerate(){',
    group(coordinates)+'=update('+[...coordinates,...params].join(',')+');',
    '}}}}'
  ];
  return {roots,source:lines.join('\n'),lanes};
}

export function scalars(spec,laws,kappa){
  keys(spec,['functions','scan']);
  const {roots,source,lanes}=planeScan(spec.scan,spec.functions);
  assert.ok(!Object.values(roots).some(([key])=>key==='smooth'));
  const code=scalarGraph(spec.functions,{smooth:['smooth',['f32'],['f32']],...roots},laws,kappa);
  return code+'pub const PLANES:usize='+lanes+';\n'+source+'\n';
}
