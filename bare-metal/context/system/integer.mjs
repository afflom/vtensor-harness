// A sum of products over finite index domains. Infer bound coordinates
// from typed accesses. Only exact integer products may be distributed
// over a sum or collected into an instruction with a different lane order.
import assert from 'node:assert/strict';

const names=o=>Object.keys(o).sort();
const exact=(o,keys)=>assert.deepEqual(names(o),keys.split(' ').sort(),'unbound integer field');
const extent=n=>{assert.ok(Number.isSafeInteger(n)&&n>0,'invalid extent');return n};
// Host-language integer carriers. A mathematical upper bound may exceed
// every carrier. It must survive normalization before provider admission.
const widths=new Map([['i32',32n],['i64',64n],['i128',128n]]);
const capacity=type=>(1n<<(widths.get(type)-1n))-1n;
const magnitude=type=>1n<<(BigInt(type.slice(1))-1n);

export function carrier(bound,available) {
  assert.ok(typeof bound==='bigint'&&bound>=0n,'invalid signed magnitude');
  assert.ok(Array.isArray(available)&&available.length&&new Set(available).size===available.length&&
    available.every(type=>widths.has(type)),'unverified integer carrier');
  const result=[...widths.keys()].find(name=>available.includes(name)&&capacity(name)>=bound);
  assert.ok(result,'unrepresentable integer result');
  return result;
}

function physical(d) {
  const {signed,...rules}=d;
  assert.deepEqual(rules,{operand:'i8',gain:'i32',subtotal:'i32',reduction:'disjoint sum',
    scale:'after dot',rounding:'consumer',select:['minimum sufficient width','latest exact join']},
    'unknown signed dot realization');
  carrier(0n,signed);
  return d;
}

const identifier=id=>assert.ok(typeof id==='string'&&id.length,'missing coordinate');

// sign-symmetric bounds include the most negative byte. A bound on the
// sum of absolute products also covers every SIMD subtotal and prefix.
export function network(form,ports) {
  exact(form,'free value');
  const free=Array.isArray(form.free)?form.free:[form.free];
  free.forEach(identifier);
  assert.ok(free.length&&new Set(free).size===free.length,'aliased free axes');
  const variables=new Map(free.map(a=>[a,'free'])),dimensions=new Map(),reads=new Map();
  const active=new Set(free);
  function visit(term) {
    assert.ok(Array.isArray(term),'invalid integer term');
    const [op,...args]=term;
    if(op==='read') {
      const [port,...axes]=args;
      assert.ok(ports.has(port)&&!reads.has(port),'unresolved or repeated operand');
      const {shape,bound}=ports.get(port);
      assert.equal(axes.length,shape.length,'integer rank mismatch');
      assert.equal(axes.length,new Set(axes).size,'aliased index');
      for(const [i,a] of axes.entries()) {
        assert.ok(active.has(a),'unbound coordinate');
        const size=shape[i];
        if(size!==null)extent(size);
        if(dimensions.has(a))assert.equal(dimensions.get(a),size,'incompatible coordinate');
        dimensions.set(a,size);
      }
      reads.set(port,axes);
      return BigInt(extent(bound));
    }
    assert.equal(args.length,2,'integer arity');
    const [a,b]=args;
    if(op==='mul')return visit(a)*visit(b);
    assert.equal(op,'sum','unknown integer operator');
    identifier(a);
    assert.ok(!variables.has(a),'shadowed coordinate');
    variables.set(a,'bound');
    active.add(a);
    const value=visit(b);
    active.delete(a);
    assert.ok(dimensions.has(a),'unused reduction');
    return value*BigInt(extent(dimensions.get(a)));
  }
  const maximum=visit(form.value).toString();
  assert.equal(dimensions.get(free[0]),null,'missing free domain');
  for(const a of free)assert.ok(dimensions.has(a),'unused free coordinate');
  assert.equal(reads.size,ports.size,'missing operand');
  // Canonicalize by physical port incidence, never by binder spelling.
  const order=[...free];
  for(const name of ports.keys())for(const a of reads.get(name))if(!order.includes(a))order.push(a);
  const incidence=Object.fromEntries([...ports.keys()].map(p=>[p,reads.get(p).map(a=>order.indexOf(a))]));
  return {incidence,shape:order.map(a=>dimensions.get(a)),maximum};
}

function select(form,{lanes,integer:{groups,gain}},target) {
  const width=extent(extent(lanes)/extent(groups));
  const weighted=gain!==undefined;
  const shape=weighted?[groups,width]:[width];
  assert.ok(weighted||groups===1,'missing scale domain');
  const bound=Number(magnitude(target.operand));
  const ports=new Map([['weight',{shape,bound}],['activation',{shape:[null,...shape],bound}]]);
  if(weighted)assert.ok(BigInt(extent(gain))<=capacity(target.gain),'unrepresentable integer gain');
  if(weighted)ports.set('gain',{shape:[groups],bound:gain});
  const graph=network(form,ports);
  const {weight,activation,gain:factor}=graph.incidence;
  // A paired byte dot eliminates the final shared axis. A broadcast
  // scalar may stay outside that reduction only if independent of it.
  assert.deepEqual(activation,[0,...weight],'permuted activation');
  if(factor)assert.deepEqual(factor,weight.slice(0,-1),'gain depends on dot coordinate');
  const dot=weight.at(-1);
  const folds=weight.filter(a=>a!==dot);
  // The unscaled product may stay striped through the gain and the
  // outer reduction only while *every* possible subtotal is representable.
  const product=BigInt(bound)**2n;
  const result=carrier(BigInt(graph.maximum),target.signed);
  const max=capacity(target.subtotal);
  const join=BigInt(graph.maximum)<=max?'output':product*BigInt(width)<=max?'group':'instruction';
  assert.equal(graph.shape[dot],width);
  return {graph,width,folds,free:activation[0],lanes,result,join,
    instructionCapacity:(max/product).toString()};
}

const call=(name,...args)=>name+'('+args.join(',')+')';
const loop=(i,size,body)=>'for '+i+' in 0..'+size+'{\n'+body.join('\n')+'\n}';

// Emit per-domain instructions at their shallowest legal depth. No
// value of the free coordinate is needed to bind the coefficient view.
function emit({graph,width,folds,free,lanes,result,join,instructionCapacity},symbol) {
  const {incidence,shape}=graph;
  const code=[],index=a=>'i'+a;
  const bind=(a,op)=>{code.push({axes:a,op});};
  const coordinate=folds.map(index).join(',');
  const user=index(free);
  const row='xs['+user+']';
  const input=folds.length?'&'+row+'.as_chunks::<'+width+'>().0['+coordinate+']':row;
  const weighted=!!incidence.gain;
  const value=weighted?'(w,m)':'w';
  bind(folds,'let '+value+'='+call('read',coordinate)+';');
  const acc='out['+user+']';
  const order=[...folds,free];
  const striped=join==='output', split=join==='instruction';
  const zero=striped?'partial_zero()':'0'+result;
  const widen=x=>call(result+'::from',call('horizontal',x));
  const term=call('accumulate','sum','w[j]','&input[j*V..]');
  // Contract the common vector coordinate first. When necessary, join
  // subdomains before applying a gain or folding the remaining axes.
  bind(order,'let input='+input+';');
  const lanesPerGroup='GROUP_SIZE/V';
  const update='sum='+term+';';
  if(split) {
    const span=instructionCapacity+'/V';
    bind(order,'let mut joined='+zero+';');
    bind(order,'for start in (0..'+lanesPerGroup+').step_by('+span+'){'+
      'let mut sum=partial_zero();for j in start..(start+'+span+').min('+lanesPerGroup+'){'+update+'}'+
      'joined+='+widen('sum')+';}');
  } else {
    bind(order,'let mut sum=partial_zero();');
    bind(order,loop('j',lanesPerGroup,[update]));
  }
  let partial=split?'joined':striped?'sum':widen('sum');
  if(weighted)partial=striped?call('partial_scale',partial,'m'):partial+'*'+call(result+'::from','m');
  bind(order,acc+'='+(striped?call('partial_add',acc,partial):acc+'+'+partial)+';');
  function nest(depth) {
    const body=code.filter(c=>c.axes.length===depth).map(c=>{
      assert.deepEqual(c.axes,order.slice(0,depth),'unrealized broadcast');
      return c.op;
    });
    if(depth<order.length) {
      const axis=order[depth];
      body.push(loop(index(axis),shape[axis]??'N',nest(depth+1)));
    }
    return body;
  }
  return [
    'const _:()=assert!(GROUP_SIZE=='+width+'&&V>0&&V<='+instructionCapacity+
      '&&GROUP_SIZE%V==0&&size_of::<Pair>()==GROUP_SIZE);',
    '#[inline(always)] fn '+symbol+'<const N:usize>(read:impl Fn('+
      folds.map(()=>'usize').join(',')+')->'+(weighted?'(Pair,i32)':'Pair')+
      ',xs:[&[i8;'+lanes+'];N])->['+result+';N]{',
    'let mut out=['+zero+';N];',...nest(0),
    striped?'out.map(|v|'+widen('v')+')':'out','}'
  ].join('\n');
}

export function integers(spec,units,kappa) {
  exact(spec,'domain ownership overflow equations bindings realization');
  const target=physical(spec.realization);
  assert.equal(spec.domain,'exact signed');
  assert.equal(spec.ownership,'borrowed immutable');
  assert.equal(spec.overflow,'reject');
  const roles={signedGrid:'weighted_product',parityGrid:'weighted_product',pair:'pair_product'};
  const outputs=new Map(),evidence=new Map();
  const programs=new Map(),abi=new Map(),used=new Set(),covered=new Set();
  for(const unit of units.values()) {
    const {basis,integer}=unit;
    if(!Object.hasOwn(roles,basis))continue;
    assert.ok(integer&&Object.hasOwn(spec.bindings,basis),'unbound integer dependency');
    const id=spec.bindings[basis];
    identifier(id);
    assert.ok(Object.hasOwn(spec.equations,id),'unknown integer equation');
    covered.add(basis);
    used.add(id);
    const plan=select(spec.equations[id],unit,target);
    outputs.set(basis,plan.result);
    evidence.set(basis,plan);
    const name=roles[basis];
    const symbol='integer_'+kappa(Buffer.from(JSON.stringify(plan))).slice(7);
    if(abi.has(name))assert.equal(abi.get(name),symbol,'incompatible shared integer ABI');
    abi.set(name,symbol);
    programs.set(symbol,emit(plan,symbol));
  }
  assert.deepEqual([...covered].sort(),names(spec.bindings),'unrealized basis');
  assert.deepEqual([...used].sort(),names(spec.equations),'unreachable integer equation');
  const aliases=[...abi.keys()].map(name=>{
    const basis=Object.keys(roles).find(k=>roles[k]===name&&outputs.has(k));
    const type=name.split('_').map(word=>word[0].toUpperCase()+word.slice(1)).join('');
    return 'pub type '+type+'='+outputs.get(basis)+';';
  });
  const source=[...aliases,...programs.values(),...[...abi].map(([n,s])=>'use self::'+s+' as '+n+';'),''].join('\n');
  return {source,outputs,evidence};
}
