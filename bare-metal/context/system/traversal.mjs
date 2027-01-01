// Finite indexed recurrence. Axes describe dependencies, not a loop nest.
// A row is already bound by the worker's exclusive output grant.
import assert from 'node:assert/strict';

import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {identity}=await import(pathToFileURL(resolve(process.env.HARNESS||'../..','src/prism/intent.mjs')));
const {demand,bindDemand,residence,realize}=await import(pathToFileURL(resolve(process.env.HARNESS||'../..','prism/obligations/demand.mjs')));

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

// Shapes and the ordered numerical contract are one program. All
// physical rows are instances of this graph, never separate definitions.
export function family(spec) {
  const {flow,traversal:{ordered,independent,outer,write}}=spec;
  const {ownership,producers,observation}=flow;
  fields(flow,['producers','observation','ownership','implementations']);
  assert.deepEqual(ownership,{coefficient:'borrow',input:'borrow',previous:'exclusive',result:'publishOnce'});
  const instructions=Object.fromEntries(Object.entries(signatures).map(([op,[inputs,output]])=>
    [op,{inputs,output,law:identity([op,op==='advance'||op==='finish'?
      spec.equations:spec.settlement]),reduce:op==='fold'}]));
  const nodes=Object.fromEntries(Object.entries(producers).map(([id,value])=>{
    assert.ok(Array.isArray(value));
    const [op,...args]=value;
    if(instructions[op]?.reduce){
      assert.deepEqual([args.shift()],ordered,'invalid recurrence axis');
      args.unshift(ordered);
    }
    return [id,[op,...args]];
  }));
  return demand({axes:[...outer,...ordered,...independent],sources:[
    ['coefficient','bytes','immutable',spec.coefficient.slice(1)],
    ['input','packet','immutable',spec.input.slice(1)],
    ['previous','state','state',spec.accumulator],
    ['initial','seed','seed',spec.accumulator]
  ],instructions,nodes,observations:[[observation,'scalar',write]]});
}
export {bindDemand,residence,realize};

export function schedule(spec) {
  const {implementations}=spec.flow;
  const {steps,schedule,ports,roots}=family(spec).manifest;
  const [advance,settle]=schedule;
  assert.equal(schedule.length,2,'incomplete reduction');
  const [row,unit,consumer]=advance.axes;
  assert.deepEqual(advance.axes,[0,1,2]);
  assert.deepEqual(settle.axes,[row,consumer]);
  const region=scope=>scope.steps.map(i=>{
    const {op,axes}=steps[i];
    assert.deepEqual(axes,scope.axes.slice(0,axes.length),'non-nested support');
    return {op,depth:axes.length-1};
  });
  const body=region(advance),after=region(settle);
  const root=steps[roots[0].step];
  const fold=steps[root.args[0].step];
  assert.deepEqual(fold.bound,[unit]);
  const update=steps[fold.args[1].step];
  const basis=steps[update.args[0].step];
  const input=ports[update.args[2].slot];
  const packed=Object.entries(implementations).map(([op,pattern])=>{
    assert.ok(Object.hasOwn(borrowed,op),'unsupported physical instruction');
    assert.deepEqual(pattern,[update.op,basis.op],'incompatible instruction composition');
    const {ports,array}=borrowed[op];
    assert.ok(ports.every(x=>x===input.type));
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
