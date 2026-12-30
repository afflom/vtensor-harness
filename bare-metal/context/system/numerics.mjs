// Link the released decoder equations to the board's register ABI. Only
// names in a trusted signature can become Rust identifiers. Each operation
// has a single result type and retains its declared operand order.
import assert from 'node:assert/strict';

const scalar='f32', wide='f64', integer='i32', lanes='[f32;SUMS]';
const binary={add32:['+',scalar],sub32:['-',scalar],mul32:['*',scalar],
  div32:['/',scalar],add64:['+',wide],div64:['/',wide]};
const unary={
  sqrt32:x=>'libm::sqrtf('+x+')',
  abs:x=>'('+x+').abs()',neg:x=>'-('+x+')',
  softplus:x=>'crate::math::smooth('+x+')',
  exp:x=>'prism_products::ops::exponential('+x+').expect("invalid exponent")',
  sigmoid:x=>'prism_products::ops::sigmoid('+x+').expect("invalid sigmoid")'
};
export function expression(term,ports,type,used) {
  const emit=(arg,t)=>expression(arg,ports,t,used);
  if(typeof term==='string') {
    if(term==='unit64') { assert.equal(type,wide); return '1.0_f64'; }
    if(term==='normal16') { assert.equal(type,scalar); return 'half::f16::MIN_POSITIVE.to_f32()'; }
    if(term==='minimum'&&!Object.hasOwn(ports,term)) { assert.equal(type,scalar); return 'ROOT_MINIMUM'; }
    if(term==='one'||term==='zero'||term==='gridWidth') {
      assert.equal(type,scalar);
      return {one:'1.0_f32',zero:'0.0_f32',gridWidth:'(VECTOR as f32)'}[term];
    }
    assert.ok(Object.hasOwn(ports,term) && ports[term]===type,'unbound or mistyped '+term);
    used.add(term);
    return term;
  }
  assert.ok(Array.isArray(term)&&typeof term[0]==='string','bad numerical term');
  const [op,...args]=term;
  const arity=n=>assert.equal(args.length,n,'wrong arity of '+op);
  if(Object.hasOwn(binary,op)) {
    arity(2);
    const [symbol,kind]=binary[op];
    assert.equal(kind,type,'unapproved precision');
    return '('+emit(args[0],kind)+' '+symbol+' '+emit(args[1],kind)+')';
  }
  if(op==='pow64') {
    arity(2);
    assert.equal(type,wide);
    return 'libm::pow('+emit(args[0],wide)+','+emit(args[1],wide)+')';
  }
  if(op==='neg64') {
    arity(1);
    assert.equal(type,wide);
    return '-('+emit(args[0],wide)+')';
  }
  if(op==='sqrt64') {
    arity(1);
    assert.equal(type,wide);
    return 'libm::sqrt('+emit(args[0],wide)+')';
  }
  if(op==='widen') {
    arity(1);
    assert.equal(type,wide);
    return 'f64::from('+emit(args[0],scalar)+')';
  }
  assert.equal(type,scalar);
  if(op==='round') {
    arity(1);
    const from=Array.isArray(args[0])?wide:ports[args[0]];
    assert.ok(from===wide||from===integer||from==='i64'||from==='i128','invalid rounding source');
    return '('+emit(args[0],from)+' as f32)';
  }
  if(op==='max32') {
    arity(2);
    return '('+emit(args[0],scalar)+').max('+emit(args[1],scalar)+')';
  }
  if(op==='signedRoot') {
    arity(2);
    const v=emit(args[0],scalar), m=emit(args[1],scalar);
    return '{ let z='+v+'; if z==0.0 {0.0} else {libm::sqrtf(z.abs().max('+m+')).copysign(z)} }';
  }
  if(op==='fold32') {
    arity(2);
    return emit(args[1],lanes)+'.into_iter().fold('+emit(args[0],scalar)+', |a,b| a+b)';
  }
  assert.ok(Object.hasOwn(unary,op),'unbound numerical operator '+op);
  arity(1);
  return unary[op](emit(args[0],scalar));
}
function method(name,ports,result,term) {
  const used=new Set();
  const value=expression(term,ports,result,used);
  assert.equal(used.size,Object.keys(ports).length,'unused numerical input '+name);
  const args=Object.entries(ports).map(([id,type])=>id+':'+type).join(',');
  return '#[inline(always)] pub fn '+name+'('+args+')->'+result+' { '+value+' }';
}

// Equal updates can share one compiled method. Their mutable state and
// finishing expressions remain separate, including the indexed grid divisor.
export function reductions(programs) {
  const output=['#[allow(unused_parens)] pub mod reduce {','use crate::{SUMS,layout::VECTOR};'];
  function common(name,consumers,inputs,kind,select) {
    const terms=consumers.map(k=>select(programs[k]));
    for(const t of terms) assert.deepEqual(t,terms[0],'unequal reduction '+name);
    output.push(method(name,inputs,kind,terms[0]));
  }
  const dense=['Plain','Bfloat'], scaled=['Symmetric','Explicit','Indexed'];
  const affine=['AffineFour','AffineFive'], grouped=[...affine,'SignedSix'];
  assert.deepEqual(Object.keys(programs).sort(),[...dense,...scaled,...grouped].sort());
  for(const key of Object.keys(programs)) {
    const states=affine.includes(key)?['lanes','total']:key==='SignedSix'?['lanes']:['total'];
    assert.deepEqual(Object.keys(programs[key].state).sort(),states,'unconsumed state');
  }
  const total=p=>p.state.total, finish=p=>p.output;
  common('wide',dense,{total:wide,coefficient:scalar,activation:scalar},wide,total);
  common('narrow',dense,{total:wide},scalar,finish);
  common('scaled',scaled,{total:scalar,scale:scalar,factor:scalar,integer},scalar,total);
  common('direct',['Symmetric','Explicit'],{total:scalar},scalar,finish);
  common('indexed',['Indexed'],{total:scalar},scalar,finish);
  common('residue',grouped,{lanes:scalar,scale:scalar,factor:scalar,partial:integer},scalar,p=>p.state.lanes);
  common('correct',affine,{total:scalar,minimum:scalar,factor:scalar,correction:integer},scalar,total);
  common('affine',affine,{total:scalar,lanes},scalar,finish);
  common('signed',['SignedSix'],{lanes},scalar,finish);
  return output.join('\n')+'\n}\n';
}

// These are the caller's ordered ports. The operand program, including
// its rounding points, belongs to the separately admitted numerical model.
const signatures={
  accumulate:'total value factor',normalize:'value divisor',product:'value factor',
  pool:'total value',gate:'value logit',gain:'logit',inject:'logit',
  decay:'logit bias scale',rotary_real:'a b c s',rotary_imag:'a b c s',
  attenuation:'pivot score',mass:'total prior weight',attend:'total prior value weight',
  attention_output:'total mass logit',route:'score maximum',
  reciprocal:'value',scale:'width',unit_norm:'width',sum:'total value',inverse_mass:'total',
  selected_mass:'total',maximum:'a b',conditioning:'score',frequency:'base width'
};
export function arithmetic(board,graph) {
  const x=graph.execution;
  assert.equal(x.provider,board.modelKappa,'incompatible numerical provider');
  assert.equal(x.capability,'decoder');
  for(const field of ['states','events','initial','cells'])
    assert.deepEqual(graph[field],board[field],'incompatible numerical lifecycle');
  for(const field of ['activation','reduction'])
    assert.equal(x[field],board.execution.projection.domain[field],'unbound numerical law');
  assert.deepEqual(x.wide,{scale:['width'],sum:['total'],inverse_mass:['total'],selected_mass:['total'],frequency:['base','width']});
  assert.deepEqual(x.wideResults,['sum']);
  assert.deepEqual(Object.keys(x.constants),['minimum']);
  const {minimum}=x.constants;
  assert.ok(Number.isFinite(minimum)&&Math.fround(minimum)>0&&Number.isFinite(Math.fround(minimum)));
  assert.deepEqual(x.semantics,{inputs:'typed',state:'ordered',contraction:'separate',
    ties:'firstOrdinal',effects:'linear'},'unbound arithmetic semantics');
  assert.deepEqual(Object.keys(x.functions).sort(),Object.keys(signatures).sort(),'incomplete arithmetic');
  const source=['const ROOT_MINIMUM:f32='+minimum+'_f32;'];
  for(const [name,ports] of Object.entries(signatures)) {
    const f=x.functions[name];
    assert.deepEqual(Object.keys(f).sort(),['ports','result']);
    assert.deepEqual(f.ports,ports.split(' '),'invalid numerical signature '+name);
    const inputs=Object.fromEntries(f.ports.map(p=>[p,x.wide[name]?.includes(p)?wide:scalar]));
    source.push(method(name,inputs,x.wideResults.includes(name)?wide:scalar,f.result));
  }
  return source.join('\n')+'\n';
}

// Sparse index reduction uses separate binary32 products and ordered
// additions. Its standalone consumer does not need the decoder SDK.
export function sparse(terms) {
  assert.deepEqual(Object.keys(terms).sort(),['coordinate','head']);
  return method('coordinate',{total:scalar,x:scalar,y:scalar},scalar,terms.coordinate)+'\n'+
    method('head',{total:scalar,dot:scalar,factor:scalar},scalar,terms.head)+'\n';
}

// Compile map, reduction and gather edges to an owned score buffer and
// one compact selection. Each read must name an already available register.
export function routing(program) {
  const inPlace=new Set(program.filter(([,op])=>['route','product','normalize'].includes(op)).map(([, ,from])=>from));
  const source=['#[inline] fn route(mut scores:V,count:usize)->(Vec<usize>,V){'];
  const kinds=new Map([['scores','rows']]);
  const combine={maximum:['f32::NEG_INFINITY','f32'],sum:['-0.0_f64','f64']};
  const unaryResult={inverse_mass:'f32',selected_mass:'f32'};
  const row=(key,type)=>assert.equal(kinds.get(key),type,'unbound routing input');
  for(const [name,op,...args] of program) {
    assert.match(name,/^[a-z][a-z0-9_]*$/);
    assert.ok(!kinds.has(name),'duplicate routing output');
    const [from,k]=args;
    assert.equal(args.length, ['route','product','normalize','gather'].includes(op)?2:1);
    const give=(kind,value)=>{
      kinds.set(name,kind);
      source.push('let '+(inPlace.has(name)?'mut ':'')+name+'='+value+';');
    };
    if(Object.hasOwn(combine,op)) {
      row(from,'rows');
      const [seed,type]=combine[op];
      give(type,from+'.iter().copied().fold('+seed+',law::'+op+')');
    } else if(Object.hasOwn(unaryResult,op)) {
      row(from,'f64');
      give(unaryResult[op],'law::'+op+'('+from+')');
    } else if(['route','product','normalize'].includes(op)) {
      row(from,'rows');row(k,'f32');
      kinds.delete(from);
      source.push('for v in '+from+'.iter_mut(){*v=law::'+op+'(*v,'+k+');}');
      give('rows',from);
    } else if(op==='top') {
      row(from,'rows');
      give('indices','selection::ranked(&'+from+',count)');
    } else if(op==='gather') {
      row(from,'rows');row(k,'indices');
      kinds.delete(from);
      give('rows',k+'.iter().map(|&i|'+from+'[i]).collect::<V>()');
    } else throw Error('unbound routing operation');
  }
  row('ids','indices');row('gains','rows');
  source.push('(ids,gains)}');
  return source.join('\n')+'\n';
}

// A map has one linear output. Input zero is its value before the update.
// Other operands are immutable views. A column carries (data, pitch, index).
// Only calls independent of the observation coordinate can be hoisted.
export function maps(program,{functions,wide,wideResults}) {
  const types=new Map([['row','&[f32]'],['half','&[half::f16]'],
    ['column','(&[f32],usize,usize)'],['scalar','f32']]);
  const sources=['#[deny(dead_code)] mod mapped { use super::law;'];
  for(const [name,entry] of Object.entries(program)) {
    assert.match(name,/^[a-z][a-z_]*$/);
    assert.ok(Array.isArray(entry) && entry.length===2);
    const [kinds,term]=entry;
    const operands=[{text:'*cell',constant:false}],args=['out:&mut [f32]'],before=[];
    for(const kind of kinds) {
      const id='p'+operands.length;
      assert.ok(types.has(kind),'unknown operand view');
      args.push(id+':'+types.get(kind));
      if(kind==='scalar')operands.push({text:id,constant:true});
      else if(kind==='column') {
        before.push('let (data_'+id+',pitch_'+id+',index_'+id+')='+id+';',
          'assert!(index_'+id+'<pitch_'+id+');',
          'assert_eq!(out.len().checked_mul(pitch_'+id+'),Some(data_'+id+'.len()));');
        operands.push({text:'data_'+id+'[i*pitch_'+id+'+index_'+id+']',constant:false});
      } else {
        before.push('assert_eq!(out.len(),'+id+'.len());');
        operands.push({text:id+'[i]'+(kind==='half'?'.to_f32()':''),constant:false});
      }
    }
    const used=new Set(),invariants=new Map();
    function lower(node) {
      if(node==='zero')return {text:'0.0_f32',constant:true};
      if(Number.isSafeInteger(node)) {
        assert.ok(node>=0 && node<operands.length,'unbound map input');
        used.add(node);
        return operands[node];
      }
      assert.ok(Array.isArray(node));
      const [op,...args]=node;
      assert.ok(typeof op==='string'&&Object.hasOwn(functions,op));
      assert.ok(!Object.hasOwn(wide,op)&&!wideResults.includes(op),'wide map input');
      assert.equal(args.length,functions[op].ports.length,'map arity');
      const values=args.map(lower);
      const text='law::'+op+'('+values.map(v=>v.text).join(',')+')';
      if(values.some(v=>!v.constant))return {text,constant:false};
      if(!invariants.has(text)) {
        const id='fixed'+invariants.size;
        invariants.set(text,id);
        before.push('let '+id+'='+text+';');
      }
      return {text:invariants.get(text),constant:true};
    }
    const result=lower(term);
    assert.equal(used.size,operands.length,'unused map port');
    const loop=operands.slice(1).every(p=>p.constant)?
      'for cell in out':'for (i,cell) in out.iter_mut().enumerate()';
    sources.push('#[inline] pub fn '+name+'('+args.join(',')+'){',
      ...before,loop+'{*cell='+result.text+';}}');
  }
  return sources.join('\n')+'\n}\n';
}
