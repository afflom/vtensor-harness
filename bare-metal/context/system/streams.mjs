// Typed, ordered folds. A fold introduces an ordinal and its own previous
// value. A nested fold can read either enclosing binding. A future row
// cannot be addressed. Numerical calls are restricted to linked laws.
import assert from 'node:assert/strict';
const keys=(x,expected)=>assert.deepEqual(Object.keys(x).sort(),expected.split(' ').sort());
const size=(a,n)=>assert.ok(Array.isArray(a)&&a.length===n,'invalid stream arity');
const tuple=xs=>'('+xs.join(',')+',)';
const constants=new Map([
  ['zero',['scalar','0.0_f32']],['one',['scalar','1.0_f32']],
  ['zero64',['wide','0.0_f64']],['negativeInfinity',['scalar','f32::NEG_INFINITY']]
]);
const element=new Map([['rows','row'],['row','scalar'],['half','binary16']]);
const scalar=t=>['scalar','wide'].includes(t);

function scope(ops,axes){
  const used=new Set(),required=new Set();
  let serial=0;
  const fresh=()=>'v'+serial++;
  const env=new Map();
  function bind(local,name,type,rust){
    assert.ok(typeof name==='string'&&name.length&&!local.has(name)&&!constants.has(name),'duplicate stream binding');
    const value={type,rust};
    local.set(name,value);
    required.add(value);
  }
  function term(x,local=env,indices=new Map()){
    function read(value){return term(value,local,indices)}
    if(typeof x==='string'){
      if(constants.has(x)){
        const [type,rust]=constants.get(x);
        return {type,rust};
      }
      assert.ok(local.has(x),'unbound stream value '+x);
      const v=local.get(x);
      used.add(v);
      return v;
    }
    assert.ok(Array.isArray(x)&&typeof x[0]==='string','invalid stream expression');
    const [op,...params]=x;
    if(op==='at'){
      size(params,2);
      const [target,axis]=params,view=read(target);
      assert.ok(indices.has(axis),'free stream index');
      const {domain,index}=indices.get(axis);
      assert.equal(domain,view.type==='rows'?'heads':'lanes','wrong index domain');
      assert.ok(element.has(view.type),'expected indexed input');
      const rust=view.type==='rows'?'&'+view.rust+'['+index+'*width..][..width]':
        '('+view.rust+')['+index+']';
      return {type:element.get(view.type),rust};
    }
    if(op==='fold'){
      size(params,4);
      const [axis,carry,initial,expression]=params;
      assert.ok(axes.has(axis)&&!indices.has(axis),'unavailable stream domain');
      const seed=read(initial);
      assert.ok(scalar(seed.type),'invalid reduction seed');
      const index=fresh(),acc=fresh(),next=new Map(local),nested=new Map(indices);
      bind(next,carry,seed.type,acc);
      nested.set(axis,{domain:axis,index});
      const update=term(expression,next,nested);
      assert.equal(update.type,seed.type,'reduction precision mismatch');
      return {type:seed.type,rust:'(0..'+axes.get(axis)+').fold('+seed.rust+',|'+acc+','+index+'|'+update.rust+')'};
    }
    const args=params.map(read);
    const [a,b,c]=args;
    if(op==='greater'||op==='equal'){
      size(args,2);
      assert.ok(scalar(a.type)&&a.type===b.type,'invalid comparison');
      return {type:'bool',rust:'('+a.rust+(op==='greater'?'>':'==')+b.rust+')'};
    }
    if(op==='if'){
      size(args,3);
      assert.ok(a.type==='bool'&&b.type===c.type&&scalar(b.type),'incompatible alternatives');
      // Branches stay lazy. For example, the absent first pivot has no
      // finite difference, so speculatively calling exp is incorrect.
      return {type:b.type,rust:'if '+a.rust+'{'+b.rust+'}else{'+c.rust+'}'};
    }
    if(op==='decode'||op==='narrow'){
      size(args,1);
      assert.equal(a.type,op==='decode'?'binary16':'wide','invalid conversion');
      return {type:'scalar',rust:'('+a.rust+')'+(op==='decode'?'.to_f32()':' as f32')};
    }
    assert.ok(ops.has(op),'unresolved stream operation '+op);
    const {inputs,type,path}=ops.get(op);
    assert.deepEqual(args.map(x=>x.type),inputs,'invalid stream arguments '+op);
    assert.ok(!args.some(x=>x.type==='effect'),'effect used as a value');
    return {type,rust:path+'('+(type==='effect'?'row,':'')+args.map(x=>x.rust).join(',')+')'};
  }
  return {
    fresh,term,bind:(...args)=>bind(env,...args),
    demanded(name){return used.has(env.get(name));},
    close(){
      for(const item of required)assert.ok(used.has(item),'undemanded stream binding');
    }
  };
}

// Canonical dimension expressions use the interval [0, extent). The
// admitted balanced quotient maps a source ordinal into one destination.
// Multiplication is guarded once at instantiation, outside the hot loops.
function partition(x){
  assert.deepEqual(x,['floor',['product','head','groups'],'heads'],'unproven partition');
  function lower(t){
    if(typeof t==='string')return ({head:'i',groups:'G',heads:'H'})[t];
    const [op,a,b]=t;
    return '('+lower(a)+(op==='product'?'*':'/')+lower(b)+')';
  }
  return lower(x);
}

function laws(arithmetic,maps,consumed){
  const ops=new Map();
  for(const [name,f] of Object.entries(arithmetic.functions)){
    assert.match(name,/^[a-z][a-z0-9_]*$/);
    const inputs=f.ports.map(p=>arithmetic.wide[name]?.includes(p)?'wide':'scalar');
    ops.set('law.'+name,{inputs,type:arithmetic.wideResults.includes(name)?'wide':'scalar',path:'law::'+name});
  }
  for(const [name,[inputs]] of Object.entries(maps)){
    assert.match(name,/^[a-z][a-z0-9_]*$/);
    if(name===consumed)continue;
    ops.set('map.'+name,{inputs,type:'effect',path:'mapped::'+name});
  }
  return ops;
}

// A rank relation is a scalar pull over a matrix and one current row.
// The input lengths determine the extents of both ordered reductions.
function rank(graph,score){
  keys(graph,'inputs value');
  assert.deepEqual(graph.inputs.map(p=>p[1]),['rows','row','scalar']);
  const ops=new Map();
  for(const key of ['coordinate','head']){
    assert.ok(Object.hasOwn(score,key),'unbound index law');
    ops.set('score.'+key,{inputs:['scalar','scalar','scalar'],type:'scalar',path:key});
  }
  const ctx=scope(ops,new Map([['heads','heads'],['lanes','width']]));
  for(const [i,p] of graph.inputs.entries()){
    size(p,2);
    ctx.bind(p[0],p[1],'p'+i);
  }
  const value=ctx.term(graph.value);
  assert.equal(value.type,'scalar');
  ctx.close();
  return ['pub fn pull(p0:&[f32],p1:&[f32],p2:f32)->f32{',
    'let width=p1.len();','assert!(width>0&&!p0.is_empty()&&p0.len()%width==0);',
    'let heads=p0.len()/width;',value.rust,'}'].join('\n')+'\n';
}

// A grouped stream carries scalar fields per outer coordinate and one
// exclusively owned row. Every next state observes the same prior tuple.
// Dimension-dependent allocation and row addresses follow the signatures.
function stream(x,ops){
  keys(x,'stream order ownership projection codec inputs partition state seed bindings transition finish');
  assert.equal(x.stream,'causal');
  assert.equal(x.order,'ascending');
  assert.equal(x.ownership,'exclusive');
  assert.deepEqual(x.inputs.map(p=>p.slice(1)),[
    ['row','head'],['half','group'],['half','group'],['scalar','constant']
  ],'incompatible stream ABI');
  assert.deepEqual(x.projection.toSorted(),['gate','query'],'incomplete layout');
  // The physical store receives an exact-size encoded stream. A half
  // port may be constructed only by this admitted round-trip codec.
  const encodings=new Map([['binary16.rne',['half::f16','half::f16::from_f32']]]);
  assert.ok(encodings.has(x.codec),'unsupported stream encoding');
  const [storage,convert]=encodings.get(x.codec);
  const count=x.projection.length;
  const view=(name,index)=>'&packed[('+index+'*'+count+'+'+x.projection.indexOf(name)+')*width..][..width]';
  const group=partition(x.partition);
  assert.ok(![...x.state,...x.bindings,...x.inputs].some(([name])=>name==='gate'),'reserved terminal port');
  const ctx=scope(ops,new Map([['lanes','width']]));
  const observation=scope(ops,new Map());
  const seeds=[],current=[],params=[],guards=[],statements=[],types=[];
  for(const [i,[name,kind,axis]] of x.inputs.entries()){
    const id='p'+i;
    const rust=kind==='scalar'?'f32':kind==='half'?'&[half::f16]':'&[f32]';
    params.push(id+':'+rust);
    if(axis==='constant'){
      ctx.bind(name,kind,id);
    }else{
      const [n,j]=axis==='head'?['H','i']:['G',group];
      guards.push('assert_eq!('+id+'.len(),'+n+'.checked_mul(width).unwrap());');
      ctx.bind(name,kind,'&'+id+'['+j+'*width..][..width]');
    }
  }
  assert.ok(Array.isArray(x.state)&&x.state.length,'missing prior state');
  for(const [i,field] of x.state.entries()){
    size(field,3);
    const [name,init]=field;
    assert.ok(constants.has(init),'invalid initial state');
    const [kind,seed]=constants.get(init);
    const local='old'+i;
    seeds.push(seed);
    current.push(local);
    types.push(kind==='wide'?'f64':'f32');
    ctx.bind(name,kind,local);
    observation.bind(name,kind,'self.cells[i].'+i);
  }
  for(const row of x.bindings){
    size(row,2);
    const [name,expr]=row,value=ctx.term(expr);
    assert.ok(scalar(value.type)||value.type==='bool','invalid state binding');
    const id=ctx.fresh();
    statements.push('let '+id+'='+value.rust+';');
    ctx.bind(name,value.type,id);
  }
  const next=x.state.map(([,init,after])=>{
    const result=ctx.term(after);
    assert.equal(result.type,constants.get(init)[0],'incompatible state change');
    return result.rust;
  });
  const seed=ctx.term(x.seed);
  assert.ok(constants.has(x.seed)&&seed.type==='scalar','invalid row seed');
  function commit(c,expr){
    const v=c.term(expr);
    assert.equal(v.type,'effect','missing row effect');
    return v.rust+';';
  }
  const apply=commit(ctx,x.transition);
  ctx.close();
  observation.bind('gate','row',view('gate','i'));
  const finish=commit(observation,x.finish);
  assert.ok(observation.demanded('gate'),'unobserved terminal input');
  // Follow the time edge only for carries that can reach a row effect.
  // A closed cycle of unused states must not pass a local use-count test.
  const edges=new Map([...x.bindings,...x.state.map(([key,,value])=>[key,value])]);
  const live=new Set();
  function visit(expr){
    if(typeof expr==='string'){
      if(!edges.has(expr)||live.has(expr))return;
      live.add(expr);
      visit(edges.get(expr));
    }else if(expr[0]==='at')visit(expr[1]);
    else expr.slice(expr[0]==='fold'?3:1).forEach(visit);
  }
  visit(x.transition);
  visit(x.finish);
  assert.equal(live.size,edges.size,'unobserved stream recurrence');
  const source=[
    'pub fn encode(values:&[f32])->impl ExactSizeIterator<Item='+storage+">+'_{",
    'values.iter().copied().map('+convert+')}',
    'pub struct Fold<const H:usize,const G:usize>{seen:bool,cells:['+tuple(types)+';H],rows:alloc::vec::Vec<f32>,width:usize}',
    '#[allow(unused_parens)] impl<const H:usize,const G:usize> Fold<H,G>{',
    'pub fn begin(width:usize)->Self{',
    'assert!(width>0&&H>0&&G>0&&H.checked_mul(G).is_some());',
    'Self{width,seen:false,cells:['+tuple(seeds)+';H],rows:alloc::vec!['+seed.rust+';H.checked_mul(width).unwrap()]}}',
    'pub fn inputs(packed:&[f32],width:usize)->impl ExactSizeIterator<Item=&[f32]>{',
    'assert!(width>0&&packed.len()==H.checked_mul('+count+').unwrap().checked_mul(width).unwrap());',
    '(0..H).map(move |i|'+view('query','i')+')}',
    'pub fn push(&mut self,'+params.join(',')+'){',
    'let width=self.width;',...guards,
    'for (i,row) in self.rows.chunks_exact_mut(width).enumerate(){',
    'let '+tuple(current)+'=self.cells[i];',...statements,
    apply,'self.cells[i]='+tuple(next)+';}self.seen=true;}',
    'pub fn finish(mut self,packed:&[f32])->alloc::vec::Vec<f32>{',
    'assert!(self.seen);let width=self.width;assert_eq!(packed.len(),self.rows.len().checked_mul('+count+').unwrap());',
    'for (i,row) in self.rows.chunks_exact_mut(width).enumerate(){',finish,'}',
    'self.rows}}'
  ];
  return source.join('\n')+'\n';
}

// An increasing composition maps an ordinal to its visible class. Each
// operation has a least-preimage rule for a lower bound. Work in u128 so
// the successor of the last representable host ordinal remains expressible.
function selection(x) {
  keys(x,'period ordinal limit predicate');
  const {period,ordinal,limit,predicate}=x;
  assert.ok([period,ordinal,limit].every(s=>typeof s==='string'&&s.length));
  assert.equal(new Set([period,ordinal,limit]).size,3);
  size(predicate,3);
  const [comparison,left,right]=predicate;
  assert.equal(comparison,'greater');
  const field=new Map([[period,'period'],[limit,'limit']]);
  function chain(expr,root){
    if(expr===root)return [];
    assert.ok(Array.isArray(expr),'unbound ordinal');
    const [op,inner,p]=expr;
    assert.ok(op==='floor'||op==='successor','unsupported ordinal transform');
    size(expr,op==='floor'?3:2);
    if(op==='floor')assert.equal(p,period,'unguarded divisor');
    return [...chain(inner,root),op];
  }
  const lhs=chain(left,ordinal),rhs=chain(right,limit);
  function image(terms,value){
    return terms.reduce((a,t)=>t==='floor'?'('+a+'/'+field.get(period)+')':'('+a+'+1)',value);
  }
  function least(terms,value) {
    // A nonrepresentable threshold is outside every legal frontier.
    return terms.toReversed().reduce((a,t)=>t==='floor'?
      '('+a+').saturating_mul(period)':'('+a+').saturating_sub(1)',value);
  }
  // One index record is produced at each group boundary. Require exactly
  // that counting measure at this ABI, on both sides of the comparison.
  assert.deepEqual(lhs,['successor','floor'],'invalid completed-group observation');
  assert.deepEqual(rhs,['floor'],'incompatible capacity domain');
  const threshold=image(rhs,field.get(limit));
  const start=least(lhs,'('+threshold+'+1)');
  return [
    'pub fn retained(group:usize,top:usize)->usize{',
    'let (period,limit)=(group as u128,top as u128);',
    'assert!(period!=0);'+threshold+' as usize}',
    'pub fn query_start(first:usize,len:usize,skip:usize,group:usize,top:usize)->usize{',
    'assert!(skip<=len&&first.checked_add(len).is_some());',
    'let (period,limit)=(group as u128,top as u128);',
    'if period==0 {return len;}',
    'let lower='+start+';',
    'lower.saturating_sub(first as u128).clamp(skip as u128,len as u128) as usize}'
  ].join('\n')+'\n';
}

export function streams(x,arithmetic,kappa){
  keys(x.streams,'selection rank reduce');
  const {reduce,rank:pull,selection:predicate}=x.streams;
  const steps=stream(reduce,laws(arithmetic,x.maps,x.ordered.transition));
  const index=rank(pull,x.score);
  const bounds=selection(predicate);
  const stamp=source=>{
    const id=kappa(Buffer.from(source));
    assert.match(id,/^blake3:[0-9a-f]{64}$/);
    return '// '+id+'\n'+source;
  };
  return {stream:stamp(steps),pull:stamp(index),suffix:stamp(bounds)};
}
