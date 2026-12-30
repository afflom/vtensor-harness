// Finite indexed recurrence. Axes describe dependencies, not a loop nest.
// A row is already bound by the worker's exclusive output grant.
import assert from 'node:assert/strict';

const signatures={
  prepare:[['bytes'],'basis'],
  advance:[['basis','state','packet'],'successor'],
  fold:[['seed','successor'],'settled'],
  finish:[['settled'],'scalar']
};
// ABI of the two borrowed instructions in Coefficients. The Rust type
// checker independently checks the packet and mutable state cardinalities.
const borrowed={
  direct:{ports:['packet'],array:false},
  paired:{ports:['packet','packet'],array:true}
};
const fields=(x,names)=>assert.deepEqual(Object.keys(x).sort(),names.sort(),'unbound flow field');

export function schedule(spec) {
  const {flow,traversal:{ordered:[k],independent:[c],outer:[r]}}=spec;
  fields(flow,['producers','observation','ownership','implementations']);
  const {producers,observation,ownership,implementations}=flow;
  assert.deepEqual(ownership,{coefficient:'borrow',input:'borrow',previous:'exclusive',result:'publishOnce'});
  const port=(type,axes)=>({type,axes:axes.filter(i=>i!==r)});
  const sources=new Map([
    ['coefficient',port('bytes',spec.coefficient.slice(1))],
    ['input',port('packet',spec.input.slice(1))],
    ['previous',port('state',spec.accumulator)],
    ['initial',port('seed',spec.accumulator)]
  ]);
  const pending=new Set(),done=new Map();
  for(const id of Object.keys(producers))
    assert.ok(id.length&&!sources.has(id),'shadowed flow port');
  function visit(id) {
    assert.equal(typeof id,'string');
    if(sources.has(id))return sources.get(id);
    if(done.has(id))return done.get(id);
    assert.ok(Object.hasOwn(producers,id)&&!pending.has(id),'unknown or cyclic producer');
    pending.add(id);
    assert.ok(Array.isArray(producers[id]));
    const [op,...args]=producers[id];
    assert.ok(Object.hasOwn(signatures,op),'unsupported traversal instruction');
    const [types,type]=signatures[op];
    const fold=op==='fold';
    if(fold)assert.equal(args.shift(),k,'invalid recurrence axis');
    const inputs=args.map(visit);
    assert.deepEqual(inputs.map(i=>i.type),types,'invalid flow dependency');
    const axes=new Set(inputs.flatMap(i=>i.axes));
    if(fold)assert.ok(axes.delete(k),'unbound reduction');
    const value={op,inputs,type,axes:[...axes]};
    done.set(id,value);
    pending.delete(id);
    return value;
  }
  const root=visit(observation);
  assert.equal(root.type,'scalar','unsettled observation');
  assert.deepEqual(root.axes,[c],'missing output coordinate');
  assert.equal(done.size,Object.keys(producers).length,'unreachable producer');

  // Choose the legal ordering that visits every invariant producer
  // exactly once per addressed coordinate. Non-nested domains would
  // require an explicit materialization instead of this loop exchange.
  const order=[],body=[],after=[];
  for(const v of done.values()) {
    for(const a of v.axes)if(!order.includes(a))order.push(a);
    const target=v.axes.includes(k)?body:after;
    const domain=order.filter(a=>target===body||a!==k);
    const depth=Math.max(...v.axes.map(a=>domain.indexOf(a)))+1;
    assert.equal(depth,v.axes.length,'unresolved broadcast dependency');
    target.push({op:v.op,depth});
  }
  assert.deepEqual(order,[k,c],'incompatible row provider domain');
  const packed=Object.entries(implementations).map(([op,pattern])=>{
    assert.ok(Object.hasOwn(borrowed,op),'unsupported physical instruction');
    const update=root.inputs[0].inputs[1];
    assert.deepEqual(pattern,[update.op,update.inputs[0].op],'incompatible instruction composition');
    const {ports,array}=borrowed[op];
    assert.ok(ports.every(x=>x===update.inputs[2].type));
    return {op,array,width:ports.length};
  }).sort((a,b)=>a.width-b.width);
  assert.equal(new Set(packed.map(x=>x.width)).size,packed.length,'ambiguous physical instruction');
  return {body,after,packed};
}

const lines=xs=>xs.join('\n');
const block=(head,xs)=>head+'{\n'+lines(xs)+'\n}';
const each=(lhs,rhs,xs)=>block('for '+lhs+' in '+rhs,xs);
const array=xs=>'['+xs.join(',')+']';
const ids=(prefix,n)=>Array.from({length:n},(_,i)=>prefix+i);

// Sink the terminal observation into its exclusive destination. A fold
// has no runtime operation at the exit edge: its state becomes immutable.
function terminal(after,index,value) {
  for(const {op} of after) {
    if(op==='finish')value='C::finish('+value+')';
    else assert.equal(op,'fold');
  }
  return 'publish('+index+','+value+');';
}

// Emit an axis only when the first point depending on it is reached.
function nest(steps,axes,emit,depth=0) {
  const result=[];
  for(let i=0;i<steps.length;i++) {
    const step=steps[i];
    if(step.depth>depth) {
      const [lhs,rhs]=axes[depth];
      result.push(each(lhs,rhs,nest(steps.slice(i),axes,emit,depth+1)));
      break;
    }
    assert.equal(step.depth,depth);
    result.push(emit(step.op));
  }
  return result;
}

export function traversal(spec) {
  const {body,after,packed}=schedule(spec);
  const variants=[],admit=[],storage=[],arms=[];
  const units='row.chunks_exact(C::BYTES)';
  for(const {op,array:vector,width} of packed) {
    // Exact finite domain. Substitute a borrowed instruction for its
    // composition and unroll only the independent coordinate.
    const packets=ids('p',width),values=ids('x',width);
    const tag='L'+width;
    variants.push(tag+"([&'a [T];"+width+']),');
    admit.push(array(packets)+'=>Allocation::'+tag+'('+array(packets.map(x=>'*'+x))+'),');
    storage.push('Allocation::'+tag+'(_)=>0,');
    const pattern=values.reduce((x,y)=>'('+x+','+y+')','b');
    const zip=packets.reduce((x,p)=>x+'.zip(*'+p+')',units);
    const seed='C::Sum::default()';
    const state=vector?'['+seed+';'+width+']':seed;
    arms.push(block('Allocation::'+tag+'('+array(packets)+')=>',[
      'let mut carry='+state+';',
      each(pattern,zip,['C::'+op+'(b,&mut carry,'+(vector?array(values):values[0])+');']),
      ...values.map((_,i)=>terminal(after,i,vector?'carry['+i+']':'carry'))
    ]));
  }
  // Unbounded independent domain. Only state crossing a recurrence
  // edge needs backing, shared by sequential rows of this worker.
  variants.push("Mapped(&'a [&'a [T]]),");
  admit.push('xs=>Allocation::Mapped(xs),');
  storage.push('Allocation::Mapped(xs)=>xs.len(),');
  const instructions={
    prepare:'let basis=C::prepare(b);',
    advance:'basis.apply(s,&packet[k]);'
  };
  arms.push(block('Allocation::Mapped(xs)=>',[
    'scratch.fill(C::Sum::default());',
    ...nest(body,[['(k,b)',units+'.enumerate()'],['(s,packet)','scratch.iter_mut().zip(*xs)']],
      op=>{assert.ok(Object.hasOwn(instructions,op));return instructions[op];}),
    each('(i,&s)','scratch.iter().enumerate()',[terminal(after,'i','s')])
  ]));
  return lines([
    block("enum Allocation<'a,T>",variants),
    block("pub struct RowPlan<'a,T>",["units:usize,allocation:Allocation<'a,T>"]),
    block("impl<'a,T> RowPlan<'a,T>",[
      block("pub fn bind(inputs:&'a [&'a [T]],units:usize)->Self",[
        'assert!(!inputs.is_empty() && inputs.iter().all(|x| x.len()==units));',
        'Self{units,allocation:'+block('match inputs',admit)+'}'
      ]),
      block('pub fn workspace(&self)->usize',[block('match &self.allocation',storage)]),
      '#[inline(always)]',
      block('pub fn execute<C:Coefficients<Input=T>>(&self,row:&[u8],scratch:&mut [C::Sum],mut publish:impl FnMut(usize,f32))',[
        'assert_eq!(Some(row.len()),self.units.checked_mul(C::BYTES));',
        'assert_eq!(self.workspace(),scratch.len());',
        block('match &self.allocation',arms)
      ])
    ])
  ]);
}
