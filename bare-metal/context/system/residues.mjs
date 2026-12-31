// A residue is an ordered output coordinate, never a horizontal sum.
// Derive legal joins from the gain incidence and bounds on each prefix.
import assert from 'node:assert/strict';
import {network} from './integer.mjs';

const keys=x=>Object.keys(x).sort();
const natural=x=>{assert.ok(Number.isSafeInteger(x)&&x>0,'inexact residue domain');return x};
const magnitude=t=>1n<<(BigInt(t.slice(1))-1n);
const fits=(bound,t)=>bound<magnitude(t);
const roles=['coefficient groups','gains per group','quotient','ordered lanes'];

function schedule(spec,unit){
  const {realization:r,expression,dimensions,coordinates}=spec;
  const {groups,width,weight,gain,count}=unit.residue;
  // The packet and ordered reduction share the group cardinality (SUMS).
  // This is a linked ABI requirement checked against both physical hosts.
  const lanes=natural(groups);
  const segments=natural(count/groups);
  const taps=natural(width/segments/lanes);
  assert.equal(groups*width,unit.lanes,'inconsistent residue extent');
  const shape=[groups,segments,taps,lanes];
  const ports=new Map([
    ['weight',{shape,bound:weight}],
    ['activation',{shape:[null,...shape],bound:Number(magnitude(r.operand))}],
    ['gain',{shape:[groups,segments],bound:gain}]
  ]);
  const graph=network(expression,ports);
  assert.deepEqual(keys(dimensions),coordinates.toSorted(),'unbound shape');
  assert.deepEqual(coordinates.map(a=>dimensions[a]),roles,'invalid coordinate order');
  const [consumer,residue]=expression.free;
  assert.deepEqual(expression.free,[consumer,coordinates.at(-1)],'unbound residue');
  assert.deepEqual(graph.shape,[null,lanes,groups,segments,taps],'invalid residue shape');
  const {weight:w,activation:x,gain:m}=graph.incidence;
  assert.deepEqual(x,[0,...w],'misaligned activation');
  assert.deepEqual(m,w.slice(0,2),'misaligned gain');
  assert.deepEqual(w,[2,3,4,1],'reduction crossed residue');
  // The linear order of a field is part of the representation contract.
  // Equal extents alone cannot justify permuting its independent axes.
  function binding(t){
    const [op,name,...args]=t;
    if(op==='read'){
      const axes=name==='activation'?[consumer,...coordinates]:
        name==='gain'?coordinates.slice(0,2):coordinates;
      assert.deepEqual(args,axes,'misbound residue view');
    }else if(op==='sum')binding(args[0]);
    else {binding(name);binding(args[0]);}
  }
  binding(expression.value);
  assert.ok(fits(BigInt(gain),r.gain)&&BigInt(weight)<=magnitude(r.operand),'unrepresentable operand');
  assert.ok(fits(BigInt(graph.maximum),r.result),'residue overflow');
  // A widening pair product maps low and high bytes to the same result
  // coordinate. No other permutation is licensed by this instruction.
  const paired=2;
  const vectors=natural(taps/paired);
  const bound=BigInt(weight)*magnitude(r.operand)*BigInt(paired);
  assert.ok(fits(bound,r.subtotal),'unsafe paired subtotal');
  const run=Number((magnitude(r.subtotal)-1n)/bound);
  const span=Math.min(run,vectors);
  // Specialize the finite pull shared by all consumers. Keep a symbolic
  // consumer domain and never instantiate an occurrence per tensor row.
  const shared=m.filter(a=>w.includes(a)&&x.includes(a));
  const group=shared[0];
  const countPerGroup=graph.shape[shared[1]];
  const stride=graph.shape[w[2]]*graph.shape[w[3]]*countPerGroup;
  const views=Array.from({length:graph.shape[group]},(_,i)=>({
    group:i,activation:i*stride,gain:i*countPerGroup
  }));
  return {graph,groups,segments,lanes,taps,vectors,span,paired,views,
    subtotal:String(bound*BigInt(span)),carrier:r};
}

function emit(plan,name){
  const {groups,segments,lanes,taps,vectors,span,paired}=plan;
  // One term graph, rendered at either binding time. Symbolic addresses
  // are used only to identify a proved pre-specialization representation.
  const fixed=Object.hasOwn(plan,'views');
  function pull({group,activation,gain}){
    const body=[];
    if(!fixed)body.push('let x=&inputs[c].as_chunks::<GROUP_SIZE>().0[g];');
    for(let s=0;s<segments;s++)for(let i=0;i<vectors;i+=span){
      const parts=[];
      for(let k=i;k<Math.min(vectors,i+span);k++){
        const j=s*vectors+k;
        const x=fixed?'inputs[c]['+(activation+j*lanes*paired):'x['+j+'*V';
        parts.push('residue_pair(w['+j+'],&'+x+'..])');
      }
      const sum=parts.reduce((a,b)=>'residue_join('+a+','+b+')');
      const m=fixed?'gains.as_flattened()['+(gain+s):'gains[g]['+s;
      body.push('residue_mac(&mut acc[c],'+sum+','+m+']);');
    }
    const binder=fixed?'':'for g in 0..'+groups;
    return [binder+'{let w=read('+group+');for c in 0..N{',...body,...(fixed?['}}']:[])];
  }
  return [
    'const _:()=assert!(H=='+lanes+'&&SUMS=='+groups+'&&V==H*'+paired+
      '&&GROUP_SIZE==H*'+taps+'*'+segments+'&&LANES==SUMS*GROUP_SIZE&&size_of::<Pair>()==GROUP_SIZE);',
    '#[inline(always)] fn '+name+'<const N:usize,const G:usize>(read:impl Fn(usize)->Pair,',
    'gains:&[[i16;G];SUMS],inputs:[&[i8;LANES];N])->[[i32;SUMS];N]{',
    'assert_eq!(G,'+segments+');let mut acc=[residue_zero();N];',
    ...(fixed?plan.views:[{group:'g'}]).flatMap(pull),
    (fixed?'':'}}')+'acc.map(residue_finish)}'
  ].join('\n');
}

export function residues(spec,units,kappa){
  const {expression,coordinates,dimensions,realization,...rules}=spec;
  assert.deepEqual(rules,{domain:'exact signed',ownership:'borrowed immutable',overflow:'reject'});
  assert.deepEqual(realization,{operand:'i8',subtotal:'i16',gain:'i16',result:'i32',
    join:'latest exact',rounding:'consumer',reuse:'immutable group',coordinates:'specialize immutable axes'},'unknown residue capability');
  assert.equal(coordinates.length,new Set(coordinates).size,'aliased dimension');
  const plans=new Map();
  for(const [tag,unit] of units){
    if(!['signed','affine'].includes(unit.basis))continue;
    assert.ok(unit.residue,'unresolved residue');
    plans.set(tag,{basis:unit.basis,plan:schedule(spec,unit)});
  }
  return render(plans,kappa);
}

// The pullback of an immutable group view is defined only on a complete,
// contiguous partition. Establish the inverse before projecting any source.
export function factor(spec,units,kappa){
  const {evidence}=residues(spec,units,kappa);
  const plans=new Map();
  const {coordinates,...carrier}=spec.realization;
  for(const [tag,{plan}] of evidence){
    const {views,...symbolic}=plan;
    const {groups,width,count}=units.get(tag).residue;
    assert.equal(views.length,groups);
    for(const [g,view] of views.entries()){
      assert.deepEqual(view,{group:g,activation:g*width,gain:g*count/groups},'non-invertible view');
    }
    plans.set(tag,{basis:units.get(tag).basis,plan:{...symbolic,carrier}});
  }
  return {law:{...spec,realization:carrier},...render(plans,kappa)};
}

function render(plans,kappa){
  const evidence=new Map(),programs=new Map(),calls=[],counts=new Map();
  for(const [tag,{basis,plan}] of plans){
    if(counts.has(basis))assert.equal(counts.get(basis),plan.segments);
    counts.set(basis,plan.segments);
    // Arithmetic evidence remains distinct for different coefficient bounds.
    // Equal physical programs share one implementation.
    const {graph,subtotal,...physical}=plan;
    const id=kappa(Buffer.from(JSON.stringify(physical)));
    assert.match(id,/^blake3:[0-9a-f]{64}$/);
    const name='residue_'+id.slice(7);
    programs.set(name,emit(plan,name));
    evidence.set(tag,{id,plan});
    assert.ok(Number.isSafeInteger(tag)&&tag>=0);
    calls.push(tag+'=>'+name+'(read,gains,inputs),');
  }
  assert.deepEqual([...counts.keys()].sort(),['affine','signed'],'missing residue family');
  const source=[
    ...[...counts].map(([basis,n])=>'const '+basis.toUpperCase()+'_GAINS:usize='+n+';'),
    ...programs.values(),
    '#[inline(always)] fn residue_product<const KIND:u32,const N:usize,const G:usize>(',
    'read:impl Fn(usize)->Pair,gains:&[[i16;G];SUMS],inputs:[&[i8;LANES];N])->[[i32;SUMS];N]{',
    'match KIND{',...calls,'_=>unreachable!()}}',''
  ].join('\n');
  return {evidence,source};
}
