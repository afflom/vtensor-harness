import {operandContract} from './extent.mjs';
// Link physical integer observations to the ordered numerical program. The
// ordered state belongs to one output coordinate. The observation does not.
import assert from 'node:assert/strict';
import {expression} from './numerics.mjs';
import {traversal} from './traversal.mjs';

const tuple=items=>'('+items.join(',')+',)';
const keys=obj=>Object.keys(obj).sort();
const exact=(obj,names)=>assert.deepEqual(keys(obj),names.split(' ').sort(),'unbound row field');
const ports={
  element:{coefficient:'f32',activation:'f32'},
  signed:{scale:'f32',factor:'f32',partial:'[i32;SUMS]'},
  affine:{scale:'f32',factor:'f32',partial:'[i32;SUMS]',minimum:'f32',correction:'i32'}
};

// Each primitive names only its observed fields and the Rust type that
// provides them. Scale application, rounding and finalization are derived
// separately. Instruction selection cannot provide its own accumulator.
function primitive(unit,tag,outputs) {
  const dot=()=>{
    const integer=outputs.get(unit.basis);
    assert.ok(integer,'unbound signed reduction');
    return {scale:'f32',factor:'f32',integer};
  };
  switch(unit.basis) {
    case 'element':
      assert.ok(unit.scalar&&unit.lanes===1&&unit.read,'non-scalar projection');
      return ['Element'+tag,'Dense',ports.element];
    case 'pair': return ['Eight','Eight',dot()];
    case 'affine': return ['Affine<'+tag+'>','Grouped',ports.affine];
    case 'signed': return ['Signed<'+tag+'>','Grouped',ports.signed];
    case 'signedGrid': case 'parityGrid':
      return ['Dictionary<'+(unit.basis==='signedGrid')+'>','Grouped',dot()];
    default: assert.fail('no admitted realization of coefficient observation');
  }
}

function transition(symbol,law,inputs) {
  exact(law,'state transition');
  const {state,transition:program}=law;
  exact(program,'state output');
  const registers=keys(state);
  assert.deepEqual(registers,keys(program.state),'missing or surplus accumulator');
  const types={};
  for(const key of registers) {
    assert.match(key,/^[a-z][a-z0-9_]*$/);
    assert.ok(!Object.hasOwn(inputs,key),'aliased state');
    const def=state[key];
    exact(def,'domain precision initial');
    assert.equal(def.initial,'zero','unsupported initial condition');
    assert.ok(['scalar','residues'].includes(def.domain),'unknown index domain');
    assert.ok(['f32','f64'].includes(def.precision),'invalid accumulator precision');
    types[key]=def.domain==='scalar'?def.precision:'['+def.precision+';SUMS]';
  }
  const used=new Set(), outputs=new Set();
  const updates=registers.map(key=>{
    const {precision,domain}=state[key];
    const local={...inputs,...types};
    const array=domain==='residues';
    const binds=[];
    if(array)for(const [name,type] of Object.entries(local))if(type.startsWith('[')) {
      local[name]=type.slice(1,type.indexOf(';'));
      binds.push('let '+name+'='+name+'[j];');
    }
    const term=expression(program.state[key],local,precision,used);
    return array?'core::array::from_fn(|j|{'+binds.join('')+term+'})':term;
  });
  const result=expression(program.output,types,'f32',outputs);
  assert.deepEqual([...used].sort(),keys({...inputs,...types}),'undemanded observation or state');
  assert.deepEqual([...outputs].sort(),registers,'dropped state');
  return [
    'pub struct '+symbol+';',
    '#[allow(unused_parens)] impl Reduction for '+symbol+' {',
    'type Atom='+tuple(Object.values(inputs))+';',
    'type Sum='+tuple(Object.values(types))+';',
    '#[inline(always)] fn step('+tuple(registers)+':Self::Sum,'+tuple(Object.keys(inputs))+':Self::Atom)->Self::Sum{',
    tuple(updates),'}',
    '#[inline(always)] fn finish('+tuple(registers)+':Self::Sum)->f32{'+result+'}}'
  ].join('\n');
}

export function contractions(spec,resolved,units,outputs) {
  exact(spec,'traversal coefficient input accumulator settlement equations flow');
  const {traversal:t,equations}=spec;
  exact(t,'outer independent ordered write');
  // Prove that interchanging independent consumers and ordered units
  // cannot alter either read coordinates or any accumulator's write order.
  for(const axis of [t.outer,t.independent,t.ordered])assert.equal(axis.length,1);
  const [r,c,k]=[...t.outer,...t.independent,...t.ordered];
  assert.equal(new Set([r,c,k]).size,3,'aliased contraction axes');
  for(const id of [r,c,k])assert.ok(typeof id==='string'&&id.length);
  assert.deepEqual(spec.coefficient,['operand',r,k]);
  assert.deepEqual(spec.input,['packet',c,k]);
  assert.deepEqual(t.write,[c,r]);
  assert.deepEqual(spec.accumulator,t.write,'nonexclusive accumulator');
  assert.equal(spec.settlement,'afterLastUnit');
  const {domain,binding,programs,identity}=resolved;
  const ordered=Object.entries(binding).sort(([a],[b])=>domain.wire[a]-domain.wire[b]);
  const layouts=new Map(),laws=new Map(),variants=[],classes=[],affine=[],rows=[],sizes=[],normal=[],partial=[],tags=new Set();
  for(const [wire,method] of ordered) {
    const tag=domain.wire[wire], unit=units.get(tag);
    assert.ok(unit&&Number.isSafeInteger(tag)&&tag>=0&&!tags.has(tag),'ambiguous or missing unit');
    tags.add(tag);
    const {packet,reduction}=domain.consumers[method];
    assert.ok(resolved.packets.has(packet),'unknown packet');
    assert.ok(Object.hasOwn(equations,reduction),'unbound reduction');
    const law=equations[reduction];
    assert.equal(identity(law.transition),reduction,'changed reduction identity');
    assert.deepEqual(law.transition,programs[method],'incompatible numerical program');
    const [basis,view,inputs]=primitive(unit,tag,outputs);
    const layout={lanes:unit.lanes,view};
    assert.ok(Number.isSafeInteger(unit.lanes)&&unit.lanes>0,'invalid packet width');
    if(layouts.has(packet))assert.deepEqual(layouts.get(packet),layout,'incompatible packet consumers');
    layouts.set(packet,layout);
    const symbol='Fold_'+reduction.slice('blake3:'.length);
    assert.match(symbol,/^Fold_[a-f0-9]{64}$/);
    const lowered=transition(symbol,law,inputs);
    if(laws.has(reduction))assert.equal(laws.get(reduction),lowered,'different observation domain');
    laws.set(reduction,lowered);
    if(unit.basis==='element')rows.push(
      'pub struct '+basis+'(f32);',
      'impl Basis for '+basis+'{type Input=f32;type Atom=(f32,f32);const BYTES:usize='+unit.unit+';',
      '#[inline(always)] fn prepare(b:&[u8])->Self{Self({'+unit.read+'})}',
      '#[inline(always)] fn observe(&self,x:&f32)->Self::Atom{(self.0,*x)}}');
    const variant='U'+tag, kernel='K'+tag;
    variants.push(variant);
    classes.push('Self::'+variant+'=>dispatch::packet('+tag+'),');
    rows.push('pub type '+kernel+'=Contraction<'+basis+','+symbol+','+unit.lanes+'>;');
    normal.push('Self::'+variant+'=>projection.contract::<packed::'+kernel+'>(src,Key::'+view.toLowerCase()+'_view),');
    if(Object.hasOwn(inputs,'correction')) {
      affine.push('Self::'+variant);
      sizes.push(tag+"=>"+unit.unit+",");
      rows.push("pub type P"+tag+"<'a>=Contraction<Affine<"+tag+",Bound<'a>>,"+symbol+","+unit.lanes+">;");
      partial.push("Self::"+variant+"=>projection.packed::<packed::P"+tag+"<'_>>(src),");
    }
  }
  assert.deepEqual([...laws.keys()].sort(),keys(equations),'unused reduction');
  rows.push('pub(super) const fn affine_bytes(kind:u32)->usize{match kind{'+sizes.join('')+'_=>panic!("invalid affine unit")}}');
  const rowsFile=[traversal(spec),...[...laws.entries()].sort().map(([,v])=>v),...rows,''].join('\n');
  const kinds='#[derive(Clone,Copy)] enum Program{'+variants.join(',')+'}\n';
  const joins=[
    'impl Program {',
    'const fn class(self)->PacketClass {match self{'+classes.join('')+'}}',
    'const fn correction(self)->bool{'+(affine.length?'matches!(self,'+affine.join('|')+')':'false')+'}',
    "fn execute(self,projection:projection::Projection<'_>,src:&[&Key])->Vec<V>{match self{",
    ...normal,'}}',
    "fn partial(self,projection:projection::Projection<'_>,src:&[&[packed::Bound<'_>]])->Vec<V>{match self{",
    ...partial,'_=>panic!("unbound shared correction"),}}','}',''
  ].join('\n');
  return {rows:rowsFile,kinds,joins,tags,layouts};
}

// Import demands from SSA uses, including the selection relation. A column
// layout by itself authorizes neither a contraction nor an expert gather.
import {symbol} from './relations.mjs';
export function consumers(plans) {
  const uses=new Map();
  for(const p of Object.values(plans)) {
    const nodes=new Map(p.plan.map(n=>[n.key,n]));
    for(const port of p.ports) for(const use of port.uses) {
      const role=symbol(port.role);
      const node=nodes.get(use.key);
      assert.ok(node&&node.sources.includes(port.key),'unbound consumer');
      const op=JSON.parse(node.meaning).primitive;
      assert.ok(['dot','lookup','conv','rms','poolKeys','mul','add'].includes(op),'unresolved operand use');
      const kind=op==='dot'?(node.select?'selected':'dense'):'scalar';
      const modes=uses.get(role)??new Set();
      modes.add(kind);
      uses.set(role,modes);
    }
  }
  return uses;
}

export function linkRows(uses,roles,slots,operands,units,tags) {
  assert.deepEqual([...uses.keys()].sort(),[...roles].sort(),'unbound role');
  const links=operands.map(()=>new Set());
  for(const stage of slots) {
    assert.equal(stage.length,roles.length,'incomplete slot domain');
    for(const [i,index] of stage.entries()) {
      assert.ok(Number.isSafeInteger(index)&&index>=0&&index<=links.length,'invalid operand slot');
      if(index)for(const mode of uses.get(roles[i]))links[index-1].add(mode);
    }
  }
  return links.map((modes,i)=>{
    const [, ,tag, , ,count,pitch]=operands[i];
    if(modes.has('scalar')) {
      assert.ok(units.get(tag)?.scalar,'missing scalar realization');
      assert.ok(count===1&&pitch===0,'invalid scalar family');
    }
    const selected=modes.has('selected');
    if(selected||modes.has('dense')) {
      assert.ok(tags.has(tag),'missing contraction realization');
      if(selected)assert.ok(pitch>0&&count>0,'missing indexed operand realization');
      if(modes.has('dense'))assert.ok(count===1&&pitch===0,'non-scalar operand family');
      return 'Some(Program::U'+tag+')';
    }
    return 'None';
  });
}

// Binding-time analysis is about the coordinates a consumer needs, not
// the tensor's size, name, numerical format or the number of callers.
// Resolve the same SSA uses as linkRows, retaining the individual proofs
// until aliases have been joined at the physical operand.
export function readiness(spec,plans,relations) {
  exact(spec,'demands constraints atActivation view settle operands');
  operandContract(spec.operands);
  assert.deepEqual(spec.constraints,{conditional:'guard',selected:'selection'});
  assert.deepEqual(spec.atActivation,['binding','integrity']);
  assert.deepEqual(spec.view,{value:'binary32',access:'immutable',coverage:'whole',lifetime:'provider'});
  assert.equal(spec.settle,'beforeReady');
  const uses=consumers(plans),live=new Set(),needs=new Map();
  const conditional=new Set(relations.conditional);
  for(const name of conditional)assert.ok(uses.has(name),'unknown guard');
  for(const p of Object.values(plans)) {
    const nodes=new Map(p.plan.map(n=>[n.key,n]));
    for(const port of p.ports)for(const use of port.uses) {
      const role=symbol(port.role),node=nodes.get(use.key);
      const op=JSON.parse(node.meaning).primitive;
      live.add(op);
      const requirements=spec.demands[op];
      // Check the coordinate contract independently of the proposed schedule.
      assert.deepEqual(requirements,op==='lookup'?['index']:op==='dot'?['activation']:[],
        'incompatible input dependency '+op);
      const unresolved=new Set(requirements);
      if(node.select)unresolved.add(spec.constraints.selected);
      if(conditional.has(role))unresolved.add(spec.constraints.conditional);
      if(!needs.has(role))needs.set(role,[]);
      needs.get(role).push(unresolved);
    }
  }
  assert.deepEqual([...live].sort(),keys(spec.demands),'unbound readiness operation');
  return needs;
}

export function parameterPlan(needs,roles,slots,operands,units) {
  assert.deepEqual(keys(Object.fromEntries(needs)),[...roles].sort(),'unbound readiness role');
  const demands=operands.map(()=>[]);
  for(const stage of slots) {
    assert.equal(stage.length,roles.length,'incomplete binding domain');
    for(const [i,index] of stage.entries()) {
      assert.ok(Number.isSafeInteger(index)&&index>=0&&index<=operands.length,'invalid binding');
      if(index)demands[index-1].push(...needs.get(roles[i]));
    }
  }
  const activation=[],deferred=[];
  for(const [i,all] of demands.entries()) {
    const whole=all.filter(d=>[...d].every(v=>v==='guard'));
    if(!whole.length)continue;
    const [off,len,tag,n,rows,count,pitch]=operands[i];
    const u=units.get(tag);
    assert.ok(u?.scalar&&count===1&&pitch===0,'unresolved constant operand');
    assert.ok([off,len,n,rows,n*rows,len+off].every(Number.isSafeInteger)&&off>=0&&len>0
      &&n>0&&rows>0&&len%u.unit===0&&len/u.unit*u.lanes===n*rows,'invalid constant shape');
    (whole.some(d=>!d.size)?activation:deferred).push(i);
  }
  const ordered=activation.sort((a,b)=>operands[a][0]-operands[b][0]);
  const indices=operands.map(()=>null);
  for(const [slot,i] of [...ordered,...deferred].entries())indices[i]=slot;
  return {indices,activation:ordered,views:ordered.map(i=>units.get(operands[i][2]).nativeFloat && operands[i][0]%Float32Array.BYTES_PER_ELEMENT===0)};
}

export function parameterBindings({indices,activation,views}) {
  const entries=activation.map((i,s)=>'('+i+','+views[s]+')');
  return [
    'static PARAMETERS:&[Option<usize>]=&['+indices.map(s=>s===null?'None':'Some('+s+')').join(',')+'];',
    'const PARAMETER_COUNT:usize='+indices.filter(s=>s!==null).length+';',
    'static AT_ACTIVATION:&[(usize,bool)]=&['+entries.join(',')+'];'
  ].join('\n');
}
