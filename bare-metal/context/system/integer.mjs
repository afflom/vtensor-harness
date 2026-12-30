// A sum of products over finite index domains. Infer bound coordinates
// from typed accesses. Only exact integer products may be distributed
// over a sum or collected into an instruction with a different lane order.
import assert from 'node:assert/strict';

const names=o=>Object.keys(o).sort();
const exact=(o,keys)=>assert.deepEqual(names(o),keys.split(' ').sort(),'unbound integer field');
const extent=n=>{assert.ok(Number.isSafeInteger(n)&&n>0,'invalid extent');return n};
const limit=n=>{
  assert.ok(n<=BigInt(2**31-1),'unrepresentable integer partial');
  return n;
};
const identifier=id=>assert.ok(typeof id==='string'&&id.length,'missing coordinate');

// sign-symmetric bounds include the most negative byte. A bound on the
// sum of absolute products also covers every SIMD subtotal and prefix.
export function network(form,ports) {
  exact(form,'free value');
  identifier(form.free);
  const variables=new Map([[form.free,'free']]),dimensions=new Map(),reads=new Map();
  const active=new Set([form.free]);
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
      return limit(BigInt(extent(bound)));
    }
    assert.equal(args.length,2,'integer arity');
    const [a,b]=args;
    if(op==='mul')return limit(visit(a)*visit(b));
    assert.equal(op,'sum','unknown integer operator');
    identifier(a);
    assert.ok(!variables.has(a),'shadowed coordinate');
    variables.set(a,'bound');
    active.add(a);
    const value=visit(b);
    active.delete(a);
    assert.ok(dimensions.has(a),'unused reduction');
    return limit(value*BigInt(extent(dimensions.get(a))));
  }
  const maximum=Number(visit(form.value));
  assert.equal(dimensions.get(form.free),null,'missing free domain');
  assert.equal(reads.size,ports.size,'missing operand');
  // Canonicalize by physical port incidence, never by binder spelling.
  const order=[form.free];
  for(const name of ports.keys())for(const a of reads.get(name))if(!order.includes(a))order.push(a);
  const incidence=Object.fromEntries([...ports.keys()].map(p=>[p,reads.get(p).map(a=>order.indexOf(a))]));
  return {incidence,shape:order.map(a=>dimensions.get(a)),maximum};
}

function select(form,{lanes,integer:{groups,gain}}) {
  const width=extent(extent(lanes)/extent(groups));
  const weighted=gain!==undefined;
  const shape=weighted?[groups,width]:[width];
  assert.ok(weighted||groups===1,'missing scale domain');
  const ports=new Map([['weight',{shape,bound:128}],['activation',{shape:[null,...shape],bound:128}]]);
  if(weighted)ports.set('gain',{shape:[groups],bound:gain});
  const graph=network(form,ports);
  const {weight,activation,gain:factor}=graph.incidence;
  // A paired byte dot eliminates the final shared axis. A broadcast
  // scalar may stay outside that reduction only if independent of it.
  assert.deepEqual(activation,[0,...weight],'permuted activation');
  if(factor)assert.deepEqual(factor,weight.slice(0,-1),'gain depends on dot coordinate');
  const dot=weight.at(-1);
  const folds=weight.filter(a=>a!==dot);
  return {graph,width:graph.shape[dot],folds,free:activation[0],lanes};
}

const call=(name,...args)=>name+'('+args.join(',')+')';
const loop=(i,size,body)=>'for '+i+' in 0..'+size+'{\n'+body.join('\n')+'\n}';

// Emit per-domain instructions at their shallowest legal depth. No
// value of the free coordinate is needed to bind the coefficient view.
function emit({graph,width,folds,free,lanes},symbol) {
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
  let partial=call('partial_dot','w',input);
  if(weighted)partial=call('partial_scale',partial,'m');
  const acc='out['+user+']';
  const order=[...folds,free];
  bind(order,acc+'='+call('partial_add',acc,partial)+';');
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
    'const _:()=assert!(GROUP_SIZE=='+width+');',
    '#[inline(always)] fn '+symbol+'<const N:usize>(read:impl Fn('+
      folds.map(()=>'usize').join(',')+')->'+(weighted?'(Pair,i32)':'Pair')+
      ',xs:[&[i8;'+lanes+'];N])->[i32;N]{',
    'let mut out=[partial_zero();N];',...nest(0),'out.map(horizontal)','}'
  ].join('\n');
}

export function integers(spec,units,kappa) {
  exact(spec,'domain ownership overflow equations bindings');
  assert.equal(spec.domain,'exact i32');
  assert.equal(spec.ownership,'borrowed immutable');
  assert.equal(spec.overflow,'reject');
  const roles={signedGrid:'weighted_product',parityGrid:'weighted_product',pair:'pair_product'};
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
    const plan=select(spec.equations[id],unit);
    const name=roles[basis];
    const symbol='integer_'+kappa(Buffer.from(JSON.stringify(plan))).slice(7);
    if(abi.has(name))assert.equal(abi.get(name),symbol,'incompatible shared integer ABI');
    abi.set(name,symbol);
    programs.set(symbol,emit(plan,symbol));
  }
  assert.deepEqual([...covered].sort(),names(spec.bindings),'unrealized basis');
  assert.deepEqual([...used].sort(),names(spec.equations),'unreachable integer equation');
  return [...programs.values(),...[...abi].map(([n,s])=>'use self::'+s+' as '+n+';'),''].join('\n');
}
