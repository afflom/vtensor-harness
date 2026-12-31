// Finite stream algebra. A span borrows bytes, a collection takes ownership,
// a map distributes disjoint observations and a fold carries their result.
// Only the observation sees numerical operands. It has no stream authority.
import assert from 'node:assert/strict';

const exact=(obj,names)=>assert.deepEqual(Object.keys(obj).sort(),names.split(' ').sort(),'unresolved frame fields');
const resultTypes=new Map([['word','core::sync::atomic::AtomicI64'],['integer','i128']]);
const comparisons=new Map([['less','<'],['equal','==']]);
const sources=new Map([['tag','frame.tag'],['remaining','frame.remaining'],['zero','0usize']]);
const line=(...xs)=>xs.join('\n');
const block=(header,...xs)=>line(header+' {',...xs,'}');
const error=s=>{
  assert.ok(typeof s==='string'&&/^[a-z]+( [a-z]+)*$/.test(s),'invalid refusal');
  return 'return Err('+JSON.stringify(s)+');';
};
const check=(ok,reason)=>block('if !('+ok+')',error(reason));

export function grants(g) {
  exact(g,'stackBytes operators input output team borrow precision window observation');
  const {stackBytes,operators,precision,...effects}=g;
  assert.ok(Number.isSafeInteger(stackBytes)&&stackBytes>0,'invalid stack grant');
  assert.deepEqual(effects,{input:'ordered exclusive',output:'complete observation',
    team:'joined disjoint indices',borrow:'immutable to join',
    observation:{domain:'ordered exclusive span',common:'same sample and ordinal',
      join:'product of independent carries',repeat:'retain through last read',
      publication:'after complete input and successful reductions'},
    window:{maximize:'simultaneous consumers',minimize:'borrowed bytes',capacity:'unallocated suffix'}},
    'unsupported frame effects');
  for(const [available,defined] of [[operators,['observe','span','collect','map','fold']],
      [precision,['i8','i64','i128','relaxed-load']]]) {
    assert.ok(Array.isArray(available)&&available.length&&new Set(available).size===available.length&&
      available.every(x=>defined.includes(x)),'unknown frame primitive');
  }
  return g;
}

// Unify port domains and effect scopes before emitting code. All physical
// names are locally bound. Text supplied by the model never names a Rust
// method, register, expression, or type.
export function framePlan(spec,grant) {
  exact(spec,'requires result publish');
  const allowed=new Set(grants(grant).operators);
  const {requires,result,publish}=spec;
  assert.ok(Array.isArray(requires)&&typeof publish==='string'&&/^[A-Z][A-Z_]*$/.test(publish));
  function source(s) {
    assert.ok(sources.has(s),'unbound extent');
    return sources.get(s);
  }
  const guards=requires.map(row=>{
    assert.ok(Array.isArray(row)&&row.length===4,'guard arity');
    const [op,a,b,reason]=row;
    assert.ok(comparisons.has(op),'unsupported guard');
    return check(source(a)+comparisons.get(op)+source(b),reason);
  });
  let count=0,signature;
  function visit(term,scope) {
    if(typeof term==='string') {
      assert.ok(scope.has(term),'unbound frame dependency');
      return scope.get(term);
    }
    assert.ok(Array.isArray(term)&&allowed.has(term[0]),'ungranted frame operation');
    const [op,...args]=term;
    const id='f'+count++;
    const arity=n=>assert.equal(args.length,n,'frame operator arity');
    if(op==='span'||op==='collect') {
      arity(1);
      assert.equal(scope.size,0,'worker cannot consume stream');
      const n=source(args[0]);
      assert.notEqual(args[0],'zero','empty input domain');
      if(op==='collect')assert.ok(grant.precision.includes('i64')&&grant.precision.includes('i8'),'unavailable input conversion');
      return {op,id,n,type:op==='span'?'samples':'shared'};
    }
    if(op==='observe') {
      const [output,...refs]=args;
      assert.ok(!signature&&resultTypes.has(output)&&refs.length,'invalid observation domain');
      const operands=refs.map(x=>visit(x,scope));
      assert.ok(operands.every(p=>['span','borrow'].includes(p.op)),'invalid observation operand');
      const streams=operands.filter(p=>p.op==='span');
      assert.equal(streams.length,scope.size?0:1,'ambiguous stream ownership');
      for(const binding of scope.values())assert.ok(operands.includes(binding),'undemanded frame dependency');
      signature={inputs:operands.map(p=>p.type),output};
      return {op,id,type:output,operands};
    }
    if(op==='fold') {
      arity(2);
      assert.equal(scope.size,0,'nested stream owner');
      const seed=visit(args[0],scope);
      assert.equal(seed.op,'collect','fold requires owned initial state');
      const carry={op:'borrow',type:seed.type,id:seed.id+'.as_slice()'};
      const step=visit(args[1],new Map([['carry',carry]]));
      assert.ok(step.op==='map'&&step.type===seed.type,'incompatible successor');
      // At least one complete positive extent is consumed per transition.
      return {op,id:seed.id,type:step.type,seed,step};
    }
    assert.equal(op,'map');
    arity(4);
    assert.ok(!scope.has('item'),'worker cannot consume stream');
    const [rows,width,reason,body]=args;
    const dimensions=[rows,width].map((axis,i)=>{
      if(axis==='littleWord')return {read:true,id:id+'d'+i};
      if(axis==='length') {
        assert.ok(scope.has('carry'),'unbound carried extent');
        return {id:scope.get('carry').id+'.len()'};
      }
      return {id:source(axis)};
    });
    const item={op:'borrow',type:'samples',id:id+'x'};
    const observer=visit(body,new Map([...scope,['item',item]]));
    assert.equal(observer.op,'observe','missing mapped observation');
    return {op,id,type:observer.type==='word'?'shared':'integers',dimensions,reason,item,observer};
  }
  const root=visit(result,new Map());
  assert.ok(signature&&['observe','map','fold'].includes(root.op),'missing frame observation');
  return {signature,root,guards,publish,stack:grant.stackBytes};
}

const reserve=(id,type,count)=>line('let mut '+id+'=alloc::vec::Vec::<'+type+'>::new();',
  id+'.try_reserve_exact('+count+').map_err(|_|"capacity")?;',
  id+'.resize_with('+count+',Default::default);');
const observe=node=>'observe!(self,'+node.operands.map(x=>x.id).join(',')+')';
const evaluate=(...body)=>line('life.begin_work();',...body,'life.confirm_work();');
const extent=d=>d.read?line('let mut '+d.id+'=[0;WORD];','frame.read(&mut '+d.id+')?;',
  'let '+d.id+'=usize::from_le_bytes('+d.id+');'):'';

// A mapped observer is pure and has one independent output per item.
// Maximize simultaneous work, then minimize the bytes borrowed from the
// unallocated suffix. The live input and successor already own their grants.
function mapCode(p) {
  const [a,b]=p.dimensions, n=p.id+'n', w=p.id+'w', lanes=p.id+'k';
  const target=resultTypes.get(p.observer.type);
  const store=p.type==='shared'?'*slot.get_mut()':'*slot';
  const fail='core::sync::atomic::Ordering::Relaxed';
  const action=block('match '+observe(p.observer),'Ok(v)=>'+store+'=v,','Err(_)=>failed.store(true,'+fail+'),');
  const row=block('team::each_indexed(dest,|i,slot|',
    'let '+p.item.id+'=&bytes[i*'+w+'..][..'+w+'];',action)+');';
  const lease=block('frame.borrow(dest.len()*'+w+',|bytes|',row)+')?;';
  const iterations=block('for dest in '+p.id+'.chunks_mut('+lanes+')',lease,
    block('if failed.load('+fail+')',error('numerical overflow')));
  return line(extent(a),'let '+n+'='+a.id+';',extent(b),'let '+w+'='+b.id+';',
    'let size='+n+'.checked_mul('+w+').ok_or("shape overflow")?;',
    check('size>0&&size<=frame.remaining',p.reason),
    reserve(p.id,target,n),
    'let '+lanes+'='+n+'.min(team::width()).min(heap::page_capacity(1)/'+w+');',
    check(lanes+'>0','capacity'),
    'let failed=core::sync::atomic::AtomicBool::new(false);',
    evaluate(iterations),
    'report!("EXTENT logical {} live {} width {} consumers {}",size,'+lanes+'*'+w+','+w+','+lanes+');');
}

function emit(p) {
  switch(p.op) {
    case 'observe': {
      const x=p.operands.find(o=>o.op==='span');
      if(p.access==='cursor'){
        return line('let count='+x.n+';',check('count<=frame.remaining','short input'),
          evaluate('let '+p.id+'=observe!(self,count,||{let mut byte=[0u8];frame.read(&mut byte)?;Ok::<_,&\'static str>(byte[0])})?;'));
      }
      assert.equal(p.access,'retained','unresolved input lifetime');
      return line(check(x.n+'<=frame.remaining','short input'),check(x.n+'<=heap::page_capacity(1)','capacity'),
        evaluate('let '+p.id+'=frame.borrow('+x.n+',|'+x.id+'|'+observe(p)+')??;'));
    }
    case 'collect':
      return line('let count='+p.n+';',check('count<=frame.remaining','short input'),
        reserve(p.id,resultTypes.get('word'),'count'),
        block('for v in &mut '+p.id,'let mut b=[0u8];','frame.read(&mut b)?;',
          '*v.get_mut()=i64::from(i8::from_le_bytes(b));'));
    case 'map':return mapCode(p);
    case 'fold':return line(emit(p.seed),block('while frame.remaining!=0',emit(p.step),p.id+'='+p.step.id+';'));
    default:assert.fail('unrealized frame relationship');
  }
}

export function adapter(plan) {
  const {root,guards,publish,stack}=plan;
  const format=['shared','integers'].includes(root.type)?'{:?}':'{}';
  const output='report!("'+publish+' '+format+'",'+root.id+');';
  return line('struct App;',block('impl Model for App',
    'const CONFIG_BYTES:usize=0;','const STACK_BYTES:usize='+stack+';',
    block("fn bind(_:&'static [u8],payload:&'static [u8])->Self",
      'assert!(payload.is_empty());','report!("PROGRAM {}",PROGRAM);','Self'),
    block("fn execute(&mut self,frame:&mut Frame,life:&mut lifecycle::State)->Result<(),&'static str>",
      ...guards,emit(root),check('frame.remaining==0','trailing input'),output,'Ok(())'),
    'fn unbind(self){}'));
}
