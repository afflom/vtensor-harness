// One physical method per admitted demand. Numerical leaves, keyed
// product storage and measured pricing retain separate authorities.
import assert from 'node:assert/strict';
import {regions} from './regions.mjs';

// Physical vocabulary. Each entry lowers a single field, primitive,
// constructor or operation. No ordering, selection or loops live here.
const abi={
  store:['frontier','store','field','db'],
  lease:['store','store','borrow','&mut *'],
  counters:['store','counters','field','receipt'],
  charge:['counters','counters','borrow','&mut '],
  pool:['store','pool','field','products'],
  space:['store','arena','field','arena'],
  provider:['store','price','field','price'],
  discretionary:['arena','bytes','method','discretionary'],
  reserve:['frontier','bytes','field','reserve'],
  history:['frontier','bytes','field','history_charge'],
  debit:['bytes bytes','bytes','method','saturating_sub'],
  available:['frontier','bytes','method','product_budget'],
  settle:['pool bytes','effect','method','settle'],
  release:['arena','effect','method','settle'],
  operator:['','operator','sum',{matrix:'Operator::Matrix',observation:'Operator::Observation',mixture:'Operator::Mixture'}],
  parameter:['operand','weight','field','weight'],
  size:['weight','bytes','field','len'],
  rows:['weight','extent','field','rows'],
  offset:['weight','offset','field','off'],
  matrix:['offset','operator','call','Operator::Matrix'],
  composing:['frontier','flag','field','composing'],
  requests:['counters','extent','field','demands'],
  consumers:['counters','extent','field','consumers'],
  required:['counters','bytes','field','required_bytes'],
  issue:['bytes extent','bytes','binary','*'],
  count:['keys','extent','method','len'],
  increase:['extent extent','effect','assign','+='],
  accumulate:['bytes bytes','effect','assign','+='],
  evaluate:['frontier operand keys','vectors','method','evaluate'],
  derive:['frontier keys','function','lambda','vectors',{block:true}],
  resolve:['frontier operator keys extent bytes function','vectors','method','resolve'],
  empty:['','hits','call','Vec::new'],
  contains:['pool operator','flag','method','contains'],
  keys:['keys','iter','method','iter'],
  enumerate:['iter','each:extent,&key','method','enumerate'],
  lookup:['pool operator key','optional:value','method','get::<T>'],
  entry:['extent value','entry','tuple'],
  append:['hits entry','effect','method','push',null,[0]],
  reused:['counters','extent','field','reused'],
  mixtures:['counters','extent','field','mixtures'],
  known:['hits','extent','method','len'],
  skipped:['counters','bytes','field','skipped_bytes'],
  consume:['hits','entries','method','into_iter'],
  discardIndex:['extent value','component','lambda','value',{tuple:true}],
  project:['entries component','items','method','map'],
  collect:['items','results','method','collect'],
  none:['hits','flag','method','is_empty'],
  minus:['extent extent','extent','binary','-'],
  zero:['','extent','literal','0'],
  unit:['','extent','literal','1'],
  storage:['extent','buffer','call','Vec::with_capacity'],
  entries:['hits','each:address,valueRef','borrow','&'],
  deref:['address','extent','borrow','*'],
  interval:['keys extent extent','keys','slice'],
  suffix:['keys extent','keys','tail'],
  extend:['buffer keys','effect','method','extend_from_slice',null,[0]],
  next:['extent extent','extent','binary','+'],
  view:['buffer','keys','borrow','&'],
  stream:['counters','ticks','field','stream'],
  execute:['producer frontier keys','results','invoke'],
  length:['results','extent','method','len'],
  requireExtent:['extent extent','effect','macro','assert_eq'],
  elapsed:['ticks ticks','ticks','binary','-'],
  group:['ticks','ticks','group'],
  cardinality:['extent','divisor','cast','u64'],
  amortize:['ticks divisor','ticks','binary','/'],
  pair:['iter resultRef','each:&key,valueRef','method','zip'],
  read:['results','resultRef','borrow','&'],
  height:['valueRef','extent','method','rows'],
  checkRows:['extent extent','effect','macro','assert_eq'],
  worth:['price bytes ticks','flag','method','worth'],
  quote:['bytes ticks','pricing','lambda','flag',{block:true}],
  retain:['pool operator key valueRef ticks bytes pricing','flag','method','retain'],
  retained:['counters','extent','field','retained'],
  cursor:['entries','cursor','method','peekable'],
  iterator:['results','items','method','into_iter'],
  positions:['extent extent','coordinates','binary','..'],
  range:['coordinates','coordinates','group'],
  peek:['cursor','maybeEntry','method','peek',null,[0]],
  indexed:['address valueRef','test','lambda','flag',{tuple:true}],
  at:['maybeEntry test','flag','method','is_some_and'],
  advance:['cursor','nextEntry','method','next',null,[0]],
  entryValue:['nextEntry','entry','method','unwrap'],
  result:['entry','value','field','1'],
  pull:['items','optional:value','method','next',null,[0]],
  item:['optional:value','value','method','unwrap'],
  restore:['extent','pick','lambda','value',{block:true}],
  reorder:['coordinates pick','items','method','map'],
  ended:['nextEntry','flag','method','is_none'],
  finished:['optional:value','flag','method','is_none'],
  both:['flag flag','flag','binary','&&'],
  require:['flag','effect','predicate','assert!'],
  unpack:['operand','weight extent','view',null,null,[],['Operand','weight','through']],
  projections:['counters','extent','field','projections'],
  transported:['counters','bytes','field','streamed_bytes'],
  connection:['store weight extent extent','projection','record','projection::Projection',['db','weight','through','consumers']],
  acquire:['store operand extent','projection','call','Self::projection'],
  kernel:['weight','program','method','kernel'],
  apply:['program projection keys','vectors','method','execute'],
  checked:['weight vectors','vectors','call','Self::checked'],
  vectors:['vectors','vectorIter','method','iter'],
  vectorLength:['vector','extent','method','len'],
  floats:['vector','floatIter','method','iter'],
  finite:['float','flag','method','is_finite'],
  verify:['float','scalarTest','lambda','flag',{}],
  every:['floatIter scalarTest','flag','method','all'],
  inspect:['vector','rowTest','lambda','flag',{}],
  all:['vectorIter rowTest','flag','method','all']
};

const methods={
  drop:['&mut self',{self:'frontier'},'effect',''],
  product_budget:['&self',{self:'frontier'},'bytes','usize'],
  contract:['&mut self,op:Operand,src:&[&Key],uses:usize',{self:'frontier',op:'operand',src:'keys',uses:'extent'},'vectors','Vec<V>'],
  resolve:['&mut self,base:Operator,src:&[&Key],rows:usize,bytes:usize,compute:impl FnOnce(&mut Self,&[&Key])->Vec<T>',
    {self:'frontier',base:'operator',src:'keys',rows:'extent',bytes:'bytes',compute:'producer'},'results','Vec<T>','<T: reuse::Value>'],
  projection:['db:&mut Store,op:Operand,consumers:usize',{db:'store',op:'operand',consumers:'extent'},'projection',"projection::Projection<'_>"],
  evaluate:['&mut self,op:Operand,src:&[&Key]',{self:'frontier',op:'operand',src:'keys'},'vectors','Vec<V>'],
  checked:['w:Weight,out:Vec<V>',{w:'weight',out:'vectors'},'vectors','Vec<V>']
};

export const adapter='src/products.rs',unit='.local/system/resolution.rs';
export function compile(domain,kappa){
  const {graphs,authority,...other}=domain;
  assert.deepEqual(other,{});
  assert.deepEqual(Object.keys(graphs).sort(),Object.keys(methods).sort());
  // The provider admits reads before evaluation, retention only after
  // the extent check, and arena release after settling retained products.
  assert.deepEqual(authority,{
    drop:{entry:'held',exit:'released',steps:{settle:['held','settled'],release:['settled','released']}},
    resolve:{entry:'demand',exit:'demand',steps:{lookup:['demand','demand'],execute:['demand','computed'],
      requireExtent:['computed','demand'],checkRows:['demand','demand'],retain:['demand','demand']}}
  });
  const proof=[],inherent=[],release=[];
  for(const [name,[args,params,type,rust,generic='']] of Object.entries(methods)){
    const {entry,exit,steps}=authority[name]??{entry:'bound',exit:'bound',steps:{}};
    const {source,events,trace}=regions(graphs[name],params,type,abi,steps,entry,exit,true);
    proof.push([name,trace,events]);
    const group=name==='drop'?release:inherent;
    group.push('    fn '+name+generic+'('+args+')'+(rust?'->'+rust:'')+'{',source,'    }');
  }
  const source=["impl Drop for Frontier<'_> {",...release,'}',"impl Frontier<'_> {",...inherent,'}',''].join('\n');
  return {source,proof,resolution:kappa(Buffer.from(JSON.stringify([proof,source])))};
}

// Discharge this substitution against the last admitted provider. Compare
// whole Rust tokens including patterns, type parameters and join order.
// Only layout, line comments and optional trailing separators may differ.
function lex(source){
  const rx=/\s+|\/\/[^\n]*|'_|[a-zA-Z_]\w*|[0-9]+|::|->|=>|&&|==|\+=|\.\.|[(){}.,:;<>|&*!=+\[\]\/-]/y;
  const tokens=[];
  for(let pos=0;pos<source.length;){
    rx.lastIndex=pos;
    const m=rx.exec(source);
    assert.ok(m,'unrecognized product token at '+pos);
    const token=m[0];
    if(!/^\s|^\/\//.test(token))tokens.push(token);
    pos=rx.lastIndex;
  }
  return tokens.filter((t,i)=>!(t===','&&[')', '}'].includes(tokens[i+1])));
}
export function decompose(source){
  const parts=[];
  let rest=source;
  for(const name of Object.keys(methods)){
    const re=new RegExp('^    fn '+name+'(?=[(<])[^]*?^    }\\n','gm');
    const matches=source.match(re);
    assert.equal(matches?.length,1,'ambiguous original method '+name);
    parts.push(matches[0]);
    rest=rest.replace(matches[0],'');
  }
  const block="impl Drop for Frontier<'_> {\n}\n";
  assert.equal(rest.split(block).length,2);
  rest=rest.replace(/^    \/\/ All optional consumers [^\n]*\n    \/\/ transition becomes [^\n]*\n/m,'');
  const replacement=rest.replace(block,'include!("../'+unit+'");\n');
  return {parts,replacement};
}
export function reconcile(original,residual,generated){
  const {parts,replacement}=decompose(original);
  assert.equal(residual,replacement,'unverified product adapter');
  const expected=lex("impl Drop for Frontier<'_> {"+parts.shift()+"}impl Frontier<'_> {"+parts.join('')+'}');
  const actual=lex(generated);
  assert.deepEqual(actual,expected,'changed resolution behavior');
  return actual.length;
}

// Specialize only the unresolved leaf. The same admission, cache lookup,
// ordered miss stream, retention and reassembly regions govern every
// realization, including private composition and mixed hit/miss cohorts.
export function specialize(domain){
  const rewrite=v=>{
    if(Array.isArray(v))return v[0]==='evaluate'
      ? ['factor',...v.slice(1),'packets','owners','unique','rows'] : v.map(rewrite);
    if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,rewrite(x)]));
    return v;
  };
  const [args,params,type,rust]=methods.contract;
  const graph=rewrite(domain.graphs.contract);
  const {source,trace}=regions(graph,{...params,packets:'packets',owners:'owners',unique:'keys',rows:'extent'},type,
    {...abi,factor:['frontier operand keys packets owners keys extent','vectors','method','factor']},
    {},'bound','bound',true);
  return {trace,source:'fn represented('+args+',packets:&[&Packet],owners:&[usize],unique:&[&Key],rows:usize)->'+rust+'{\n'+source+'\n}'};
}
