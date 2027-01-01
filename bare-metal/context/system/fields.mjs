// Physical records are products of fields and rectangular repetitions.
// Each leaf has an affine bit coordinate in the block. No logical output
// names are substituted into the generated program.
import assert from 'node:assert/strict';

const keys=x=>Object.keys(x).sort();
const exact=(obj,s)=>assert.deepEqual(keys(obj),s.split(' ').sort(),'unknown or missing definition');
const checked=n=>{
  assert.ok(Number.isSafeInteger(n)&&n>0,'invalid extent');
  return n;
};
const id=x=>assert.ok(typeof x==='string'&&x.length,'invalid name');
const byte=8;

export function record(tree) {
  const fields=new Map(),axes=new Map();
  function sequence(items,base,path) {
    assert.ok(Array.isArray(items)&&items.length,'empty record');
    let offset=base;
    for(const node of items) {
      assert.ok(Array.isArray(node)&&[2,3].includes(node.length),'bad field');
      const [name,size,children]=node;
      id(name);
      checked(size);
      if(node.length===2) {
        assert.ok(!fields.has(name),'aliased field');
        fields.set(name,{offset,bits:size,path});
        offset=checked(offset+size);
      } else {
        assert.ok(!path.some(x=>x.name===name),'shadowed axis');
        if(axes.has(name))assert.equal(axes.get(name),size,'incompatible axis');
        axes.set(name,size);
        const dim={name,size};
        dim.stride=sequence(children,offset,[...path,dim]);
        offset=checked(offset+size*dim.stride);
      }
    }
    return offset-base;
  }
  const bits=sequence(tree,0,[]);
  const bytes=checked(bits/byte);
  function extent(name) {
    assert.ok(axes.has(name),'unbound axis');
    return axes.get(name);
  }
  function shape(order) {
    assert.ok(Array.isArray(order)&&new Set(order).size===order.length,'duplicate traversal');
    return order.reduce((n,a)=>checked(n*extent(a)),1);
  }
  const consumed=new Set();
  function field(name) {
    assert.ok(fields.has(name),'undefined field');
    consumed.add(name);
    return fields.get(name);
  }
  function span(name) {
    const {offset,path,bits}=field(name);
    const length=path.reduce((n,d)=>checked(n*d.size),bits);
    let stride=bits;
    for(const d of path.toReversed()) {
      assert.equal(d.stride,stride,'noncontiguous field');
      stride*=d.size;
    }
    assert.equal(offset%byte,0,'unaligned origin');
    return [offset/byte,checked(length/byte)];
  }
  function close() {
    assert.deepEqual([...consumed].sort(),[...fields.keys()].sort(),'unconsumed field');
  }
  return {bytes,field,extent,shape,span,close};
}

const uint=(code,max)=>({code,max,type:'uint'});
const float=code=>({code,type:'f32'});
const type=(term,want)=>{assert.equal(term.type,want,'wrong numerical domain');return term};
const int=term=>type(term,'uint');
const real=term=>type(term,'f32').code;

// Split an affine bit offset into a byte origin and a bounded shift.
// Word reads span only fields inside the admitted block. Contiguous codes
// smaller than a byte are indexed by quotient and remainder.
function read(layout,name,env,kind) {
  const {offset,bits,path}=layout.field(name);
  const address=[String(Math.floor(offset/byte))],shift=[String(offset%byte)];
  let high=offset%byte,limit=Math.floor(offset/byte);
  for(const {name,size,stride} of path) {
    assert.ok(env.has(name),'free coordinate');
    const i=env.get(name);
    if(stride%byte===0) {
      address.push('('+i+')*'+stride/byte);
      limit+=(size-1)*stride/byte;
    } else if(byte%stride===0&&bits===stride&&size*stride%byte===0&&high===0) {
      const per=byte/stride;
      address.push('('+i+')/'+per);
      limit+=size/per-1;
      shift.push('('+i+')%'+per+'*'+stride);
      high+=byte-stride;
    } else {
      shift.push('('+i+')*'+stride);
      high+=(size-1)*stride;
    }
  }
  const at=address.join('+');
  const width=[8,16,32].find(n=>n>=high+bits);
  assert.ok(width&&limit+width/byte<=layout.bytes,'unaddressable word');
  if(kind!=='unsigned') {
    assert.equal(high,0,'misaligned float');
    assert.equal(bits,kind==='f32'?32:16,'wrong precision');
    const native=kind==='f32'?'f32':'half::bf16';
    const source=kind==='f16'?'prism_products::layout::scale(&b['+at+'..])':
      native+'::from_le_bytes(b['+at+'..][..'+width/byte+'].try_into().unwrap())'+
      (kind==='f32'?'':'.to_f32()');
    if(path.length||!env.constants)return float(source);
    if(!env.constants.has(source))env.constants.set(source,'c'+env.constants.size);
    return float(env.constants.get(source));
  }
  const word=width===8?'b['+at+']':'u'+width+'::from_le_bytes(b['+at+'..][..'+width/byte+'].try_into().unwrap())';
  const shifted=high?'('+word+'>>('+shift.join('+')+'))':word;
  const max=2**bits-1;
  return uint('('+(bits<width?'('+shifted+'&'+max+')':shifted)+' as usize)',max);
}

function lower(layout,term,env) {
  if(Number.isSafeInteger(term)&&term>=0)return uint(String(term)+'usize',term);
  assert.ok(Array.isArray(term),'untyped expression');
  const [op,...args]=term;
  const sub=t=>lower(layout,t,env);
  if(['unsigned','f16','bf16','f32'].includes(op)) {
    assert.equal(args.length,1);
    return read(layout,args[0],env,op);
  }
  assert.equal(args.length,2,'invalid operator arity');
  if(op==='lookup') {
    const [values,index]=args;
    const v=int(sub(index));
    assert.ok(Array.isArray(values)&&values.length===v.max+1&&
      values.every(n=>Number.isInteger(n)&&n>=-128&&n<=127),'incomplete signed alphabet');
    return float('f32::from(['+values.map(n=>n+'i8').join(',')+']['+v.code+'])');
  }
  const [a,b]=args.map(sub);
  if(op==='product')return float('('+real(a)+'*'+real(b)+')');
  if(op==='orient') {
    assert.equal(int(b).max,1,'nonbinary orientation');
    const x=real(a);
    return float('(if '+b.code+'==0 {-'+x+'} else {'+x+'})');
  }
  assert.ok(op==='add'||op==='mul','unknown coefficient operation');
  int(a);int(b);
  const max=op==='add'?a.max+b.max:a.max*b.max;
  assert.ok(Number.isSafeInteger(max),'integer overflow');
  return uint('('+a.code+(op==='add'?'+':'*')+b.code+')',max);
}

// Only checked numeric tags reach the wire ABI. Traversal order is a
// property of the observation, independent of the record's storage order.
function tables(defs,units) {
  const bind=[],size=[],emit=[];
  for(const [tag,d] of Object.entries(defs)) {
    assert.ok(String(Number(tag))===tag&&Number.isSafeInteger(+tag)&&+tag>=0&&+tag<2**32,'invalid tag');
    exact(d,'fields order value');
    const layout=record(d.fields),lanes=layout.shape(d.order);
    const env=new Map(d.order.map((a,i)=>[a,'i'+i]));
    env.constants=new Map();
    const scalar=real(lower(layout,d.value,env));
    let body='output('+scalar+');';
    for(const [axis,v] of [...env].reverse())
      body='for '+v+' in 0..'+layout.extent(axis)+'usize { '+body+' }';
    const prefix=[...env.constants].map(([expr,name])=>'let '+name+'='+expr+';').join('');
    body=prefix+body;
    layout.close();
    const unit=layout.bytes, variant='U'+tag;
    // A native borrow requires the identity observation of a whole
    // little-endian binary32 record. Width alone cannot prove that.
    const nativeFloat=unit===Float32Array.BYTES_PER_ELEMENT && !d.order.length
      && d.fields.length===1 && d.fields[0][1]===32
      && d.value.length===2 && d.value[0]==='f32' && d.value[1]===d.fields[0][0];
    units.set(+tag,{lanes,unit,scalar:true,nativeFloat,...(d.order.length?{}:{basis:'element',read:prefix+scalar})});
    bind.push(tag+'=>Self::'+variant+',');
    size.push('Self::'+variant+'=>('+unit+','+lanes+'),');
    emit.push('Self::'+variant+'=>{for b in bytes.as_chunks::<'+unit+'>().0 {'+body+'}},');
  }
  const values=[
    '#[derive(Clone,Copy)] pub enum Table{'+Object.keys(defs).map(k=>'U'+k).join(',')+'}',
    'impl Table {',
    'pub const fn layout(self)->(usize,usize){match self{',...size,'}}',
    'pub const fn unit(self)->usize{self.layout().0}',
    'pub const fn bind(tag:u32,len:usize,values:usize)->Self{',
    'let table=match tag{',...bind,'_=>panic!("unbound table")};',
    'let (n,k)=table.layout();assert!(len%n==0 && len/n*k==values);table}',
    '}',''
  ].join('\n');
  const table=[
    'include!("values.rs");','impl Table {',
    '#[inline] pub fn visit(self,bytes:&[u8],mut output:impl FnMut(f32)){',
    'assert_eq!(bytes.len()%self.unit(),0); match self {',...emit,'}}',
    'pub fn project(self,bytes:&[u8],values:&mut alloc::vec::Vec<f32>){self.visit(bytes,|x|values.push(x))}',
    '}',''
  ].join('\n');
  return {table,values};
}

// Derive the lane-wise gather from physical strides and logical axis
// order. A contiguous byte plane becomes one vector load. Structure
// outside that coordinate is folded into its byte origin or bit shift.
function planes(layout,{order,planes,bias}) {
  const width=layout.extent(order.at(-1)),group=order.slice(0,-1);
  const groups=layout.shape(group);
  assert.ok(Array.isArray(planes)&&planes.length&&new Set(planes).size===planes.length,'overlapping planes');
  let place=0;
  const parts=planes.map(key=>{
    const {path,bits,offset}=layout.field(key);
    assert.deepEqual(path.map(d=>d.name).sort(),order.toSorted(),'incomplete coordinate map');
    assert.equal(offset%byte,0);
    const add=[offset/byte],shift=[];
    let maximum=0;
    for(const {name,size,stride} of path) {
      if(name===order.at(-1)) {
        assert.equal(stride,byte,'noncontiguous vector');
        add.push('i*V');
        continue;
      }
      const divisor=layout.shape(group.slice(group.indexOf(name)+1));
      const index='(g/'+divisor+'%'+size+')';
      if(stride%byte===0)add.push(index+'*'+stride/byte);
      else {
        shift.push(index+'*'+stride);
        maximum+=(size-1)*stride;
      }
    }
    assert.ok(maximum+bits<=byte && place+bits<=byte,'plane crosses byte');
    const node='plane::<'+bits+','+place+'>(&b['+add.join('+')+'..],'+(shift.join('+')||0)+')';
    place+=bits;
    return node;
  });
  assert.ok(Number.isInteger(bias)&&bias>=0&&bias<=128&&(2**place-1-bias)<=127,'unrepresentable signed lane');
  const merged=parts.reduce((a,b)=>'union('+a+','+b+')');
  const code=bias?'translate('+merged+','+bias+')':merged;
  return {code,groups,width,bound:Math.max(bias,2**place-1-bias),check:'const _:()=assert!('+groups+'==SUMS&&'+width+'==GROUP_SIZE&&GROUP_SIZE%V==0);'};
}

// Normalize the finite sign action to byte masks at link time. The parity
// expansion is checked independently against the immutable SDK sign map.
function orientation(d,explicit,maximum) {
  exact(d,'action bitOrder expansion');
  assert.equal(d.action,'negate');
  assert.equal(d.bitOrder,'leastFirst');
  assert.equal(d.expansion,explicit?'identity':'evenParity');
  const count=2**(byte-Number(!explicit));
  assert.equal(maximum+1,count,'incomplete sign selector');
  const vectors=Array.from({length:count},(_,code)=>{
    const bits=Array.from({length:byte},(_,i)=>(code>>i)&1);
    if(!explicit)bits[byte-1]=bits.reduce((a,b)=>a^b);
    return bits.map(b=>b*(2**byte-1));
  });
  const symbol=explicit?'NEGATE':'PARITY';
  return 'pub(super) static '+symbol+':[[u8;SIGN_LANES];'+count+']='+JSON.stringify(vectors)+';';
}

function grid(d,explicit) {
  exact(d,'fields scale group vector mask address selector gain dimension orientation');
  const layout=record(d.fields);
  const groups=layout.extent(d.group),vectors=layout.extent(d.vector),masks=layout.extent(d.mask);
  const env=new Map([[d.group,'g']]);
  const term=(expr,axis)=>int(lower(layout,expr,axis?new Map([...env,[axis,'j']]):env));
  const address=term(d.address,d.vector),selector=term(d.selector,d.mask),gain=term(d.gain);
  const scale=real(lower(layout,d.scale,new Map()));
  assert.ok(gain.max<2**31,'signed gain overflow');
  layout.close();
  // The signed-vector provider consumes two code banks plus the compact
  // bank. The SDK independently binds vector, factor and sign domains.
  const guard=[
    groups+'==SUMS',vectors+'*VECTOR==GROUP_SIZE',masks+'==GRID_MASKS',
    address.max+'<GRID_BYTES/VECTOR',selector.max+'<'+(explicit?'NEGATE':'PARITY')+'.len()',
    gain.max+'<=2*MASK as usize+1',layout.bytes+'==Grid::'+(explicit?'Explicit':'Indexed')+'.bytes()'
  ];
  return {unit:layout.bytes,integer:{groups,gain:gain.max,codes:address.max+1,
    dimension:d.dimension,maskWidth:checked(vectors*d.dimension/masks),
    masks:selector.max+1,action:d.orientation.expansion},scale,signs:orientation(d.orientation,explicit,selector.max),check:'const _:()=assert!('+guard.join('&&')+');',
    coordinates:'{let indices:[usize;'+vectors+']=core::array::from_fn(|j|'+address.code+');'+
      'let signs=core::array::from_fn(|j|'+selector.code+' as u8);'+
      '(indices,signs,'+gain.code+' as i32)}'};
}

// A concatenation partitions the logical axis. Its pieces can be backed by
// different physical planes, as in split high and low quantization codes.
function join(layout,axis,term) {
  assert.ok(Array.isArray(term)&&term[0]==='join'&&term.length>1,'missing concatenation');
  const n=layout.extent(axis);
  const pieces=term.slice(1).map(t=>int(lower(layout,t,new Map([[axis,'(g%'+n+')']]))));
  for(const part of pieces)assert.ok(part.max<=63,'factor outside six-bit domain');
  return {bound:Math.max(...pieces.map(p=>p.max)),size:n*pieces.length,code:pieces.slice(0,-1).reduceRight((rest,p,i)=>
    'if g<'+(i+1)*n+'{'+p.code+'}else{'+rest+'}',pieces.at(-1).code)};
}

function view(layout,key) {
  const [base,size]=layout.span(key);
  return '&b['+base+'..'+(base+size)+']';
}

function affine(d) {
  exact(d,'fields order scale minimum axis factor correction planes bias');
  const layout=record(d.fields);
  const factor=join(layout,d.axis,d.factor),minimum=join(layout,d.axis,d.correction);
  assert.equal(factor.size,minimum.size,'inconsistent affine domain');
  const scales=[d.scale,d.minimum].map(t=>real(lower(layout,t,new Map())));
  const lanes=planes(layout,d);
  layout.close();
  assert.equal(factor.size,lanes.groups,'one minimum per group required');
  return {lanes:layout.shape(d.order),unit:layout.bytes,packed:lanes,
    residue:{groups:lanes.groups,width:lanes.width,weight:lanes.bound,gain:factor.bound,count:factor.size},
    scales:'('+scales.join(',')+')',
    factors:'(('+factor.code+') as i16,('+minimum.code+') as u8)'};
}

export function representations(spec,projection) {
  exact(spec,'endian grids affine tables vectors');
  assert.equal(spec.endian,'little');
  exact(spec.grids,'Explicit Indexed');
  exact(spec.affine,'AffineFour AffineFive');
  exact(spec.vectors,'SignedSix Symmetric');
  const units=new Map(),{table,values}=tables(spec.tables,units);
  const checks=[],wire=projection.domain.wire;
  const seen=new Set();
  function bind(method,layout,lanes,bytes) {
    const matches=Object.keys(projection.binding).filter(k=>projection.binding[k]===method);
    assert.equal(matches.length,1,'ambiguous method binding');
    const [key]=matches;
    assert.ok(key&&Object.hasOwn(wire,key),'unresolved projection');
    const tag=wire[key];
    assert.ok(!units.has(tag)&&!seen.has(method),'repeated format');
    seen.add(method);
    units.set(tag,{unit:layout.unit,lanes:layout.lanes,basis:layout.basis,integer:layout.integer,residue:layout.residue});
    checks.push('const _:()=assert!('+layout.lanes+'=='+lanes+'&&'+layout.unit+'=='+bytes+');');
  }
  const pair=(a,b)=>'if EXPLICIT {'+a+'}else{'+b+'}';
  const [explicit,indexed]=['Explicit','Indexed'].map(key=>{
    const d=spec.grids[key];
    const g=grid(d,key==='Explicit');
    g.lanes=checked(record(d.fields).shape([d.group,d.vector])*checked(d.dimension));
    checks.push(g.signs,g.check,'const _:()=assert!('+d.dimension+'==VECTOR);');
    g.basis=d.orientation.expansion==='identity'?'signedGrid':'parityGrid';
    bind(key,g,'LANES','Grid::'+key+'.bytes()');
    return g;
  });
  const [four,five]=['AffineFour','AffineFive'].map(key=>{
    const a=affine(spec.affine[key]);
    a.basis='affine';
    bind(key,a,'LANES','Encoding::'+key+'.bytes()');
    checks.push(a.packed.check);
    return a;
  });
  function vector(key,fields,lanes,bytes,signed=false) {
    const d=spec.vectors[key];
    exact(d,signed?'fields order bias planes':'fields order');
    const r=record(d.fields);
    const packed=signed?planes(r,d):null;
    let residue;
    if(packed){
      checks.push(packed.check);
      const {bits,path}=r.field('factor');
      assert.equal(bits,byte,'unsupported signed factor');
      assert.deepEqual(path.slice(0,-1).map(a=>a.name),d.order.slice(0,-1),'misaligned signed gain');
      residue={groups:packed.groups,width:packed.width,weight:packed.bound,gain:2**(bits-1),count:r.span('factor')[1]};
    }
    const views=fields.map(name=>view(r,name));
    r.close();
    bind(key,{unit:r.bytes,lanes:r.shape(d.order),basis:packed?'signed':'pair',residue,integer:packed?undefined:{groups:1}},lanes,bytes);
    return {views:'('+views.join(',')+')',packed};
  }
  const six=vector('SignedSix',['factor','scale'],'LANES','Encoding::SignedSix.bytes()',true);
  const eight=vector('Symmetric',['scale','code'],'Q8_WIDTH','Q8_BYTES');
  for(const [k,name] of Object.entries(projection.binding))if(!seen.has(name))
    assert.ok(units.has(wire[k])&&units.get(wire[k]).lanes===1,'missing scalar domain');
  const choose=(a,b)=>a===b?a:'if KIND==Q4_K{'+a+'}else{'+b+'}';
  const fields=[...checks,
    '#[inline(always)] pub(super) fn coefficients<const KIND:u32>(b:&[u8],g:usize,i:usize)->Lane{',
    'match KIND {Q4_K=>'+four.packed.code+',Q5_K=>'+five.packed.code+',Q6_K=>'+six.packed.code+',_=>unreachable!()}}',
    '#[inline(always)] pub(super) fn grid_coordinates<const EXPLICIT:bool>(b:&[u8],g:usize)->([usize;GROUP_SIZE/VECTOR],[u8;GRID_MASKS],i32){',
    pair(explicit.coordinates,indexed.coordinates),'}',
    '#[inline(always)] pub(super) fn grid_scale<const EXPLICIT:bool>(b:&[u8])->f32{',pair(explicit.scale,indexed.scale),'}',
    '#[inline(always)] pub(super) fn affine_views<const KIND:u32>(b:&[u8])->(f32,f32){',
    choose(four.scales,five.scales),'}',
    '#[inline(always)] pub(super) fn affine_pair<const KIND:u32>(b:&[u8],g:usize)->(i16,u8){',
    choose(four.factors,five.factors),'}',
    '#[inline(always)] pub(super) fn signed_views(b:&[u8])->(&[u8],&[u8]){',six.views,'}',
    '#[inline(always)] pub(super) fn symmetric_views(b:&[u8])->(&[u8],&[u8]){',eight.views,'}',''
  ].join('\n');
  return {table,values,fields,units};
}

// Width and pitch are measured in different units. An expert family is
// strided on disk but its encoded length counts only its own row payloads.
export function strides(units,bindings) {
  return bindings.map(binding=>{
    assert.ok(Array.isArray(binding)&&binding.length===7,'invalid binding');
    const [offset,length,tag,width,rows,count,pitch]=binding;
    assert.ok(Number.isSafeInteger(offset)&&offset>=0,'invalid origin');
    const format=units.get(tag);
    assert.ok(format,'unsupported encoding '+tag);
    const blocks=checked(checked(width)/format.lanes);
    const stride=checked(blocks*format.unit);
    const size=checked(stride*checked(rows));
    assert.equal(checked(size*checked(count)),length,'inconsistent row length');
    assert.ok(Number.isSafeInteger(pitch)&&(count===1?pitch===0:pitch>=size),'inconsistent row pitch');
    assert.ok(Number.isSafeInteger(offset+pitch*(count-1)+size),'address overflow');
    return stride;
  });
}

// Bounds come from the physical concatenation, including split planes.
// The gain and correction need not have the same numerical range.
export function correctionDomain(d){
  const layout=record(d.fields);
  const {size,bound}=join(layout,d.axis,d.correction);
  const width=layout.extent(d.order.at(-1));
  assert.equal(size,layout.shape(d.order.slice(0,-1)));
  return {size,width,bound};
}
