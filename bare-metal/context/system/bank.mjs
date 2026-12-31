// Dependent products of bounded little-endian counts and immutable extents.
// Names on the wire are local binders. Only the external ABI names survive.
import assert from 'node:assert/strict';

const exact=(x,keys)=>assert.deepEqual(Object.keys(x).sort(),[...keys].sort(),'incomplete bank domain');
const word='core::mem::size_of::<usize>()';
export function bootPlan({memory,bank}){
  const {fields,reservation,...grant}=bank;
  assert.deepEqual(grant,{order:'little',owner:'sealed loader',access:'immutable until shutdown'});
  const {domain,...rights}=reservation;
  assert.deepEqual(rights,{exclude:'linked primary',unit:'linked stack',alignment:'memory',remainder:'nonempty heap'});
  assert.equal(memory.stacks,'perAffinity');
  const order=memory.bankSegment.fields;
  exact(fields,order);
  const views={configuration:'bytes',affinities:'words',devices:'bytes',payload:'bytes'};
  const ports=new Map(),pending=new Map(),seen=new Set(),nodes=[],exports={};
  // Each read consumes a bounded interval in the preceding solution.
  // The physical emitter never has to infer the unit of a count.
  const term=(op,...args)=>{
    const id='t'+nodes.length;
    nodes.push({id,op,args});
    return id;
  };
  let at='base';
  for(const section of order){
    assert.ok(Array.isArray(fields[section])&&fields[section].length);
    for(const row of fields[section]){
      assert.ok(Array.isArray(row));
      const [name,kind,dependency]=row;
      assert.ok(typeof name==='string'&&name.length&&!seen.has(name),'duplicate binding');
      seen.add(name);
      if(kind==='boundary'){
        assert.ok(at==='base'&&row.length===2,'late bound');
        at=term('advance',at,'word');
        continue;
      }
      assert.ok(at!=='base'&&row.length===3,'unbounded bank');
      if(kind==='count'){
        assert.ok(Object.hasOwn(views,dependency)&&!seen.has(dependency),'invalid count consumer');
        const next=term('advance',at,'word');
        pending.set(name,{dependency,value:term('load',at,next)});
        at=next;
        continue;
      }
      assert.ok(Object.hasOwn(views,name)&&views[name]===kind,'incompatible observation');
      let count;
      if(name==='configuration'){
        assert.equal(dependency,'external');
        count='config';
      }else{
        const bound=pending.get(dependency);
        assert.ok(bound&&bound.dependency===name,'unbound extent');
        count=bound.value;
        pending.delete(dependency);
      }
      const bytes=kind==='words'?term('multiply',count,'word'):count;
      const end=term('advance',at,bytes);
      exports[name]=term('view',at,end);
      ports.set(name,count);
      at=end;
    }
  }
  exact(exports,Object.keys(views));
  assert.equal(pending.size,0,'unconsumed count');
  assert.equal(views[domain],'words','stack owner must be a lane');
  const others=term('remove',ports.get(domain),'primary');
  const area=term('multiply',others,'stride');
  exports.input=at;
  exports.secondary=term('align',at,'alignment');
  exports.heap=term('advance',exports.secondary,area);
  term('strict',exports.heap,'limit');
  return {nodes,exports};
}

export function bankSource(execution){
  const {nodes,exports}=bootPlan(execution);
  assert.deepEqual(execution.bankProjection,{nodes,exports},'unbound bank projection');
  const constants={word,primary:'1usize',alignment:'STACK_ALIGNMENT'};
  const fields=Object.entries(exports);
  const types=new Map();
  const declarations=[];
  // Checked target primitives. An address is materialized only after the
  // corresponding exclusive end is established. The external loader grants
  // a single bound word at base. Every further load is conditional.
  for(const {id,op,args} of nodes){
    const [a,b]=args.map(x=>constants[x]??x);
    const assign=rhs=>declarations.push('let '+id+'='+rhs+';');
    const demand=test=>declarations.push('if !('+test+'){return None;}');
    switch(op){
      case 'advance': assign(a+'.checked_add('+b+')?');demand(id+'<=limit');break;
      case 'multiply': assign(a+'.checked_mul('+b+')?');break;
      case 'remove': assign(a+'.checked_sub('+b+')?');break;
      case 'align': assign(a+'.checked_next_multiple_of('+b+')?');break;
      case 'strict': demand(a+'<'+b);break;
      case 'load': assign('read('+a+')?');break;
      case 'view':
        demand(b+'-'+a+'<=isize::MAX as usize');
        assign(a+'..'+b);
        types.set(id,'core::ops::Range<usize>');
        break;
      default: assert.fail('unresolved bank relation');
    }
  }
  return ['pub struct Bank {',...fields.map(([name,id])=>'pub '+name+':'+(types.get(id)??'usize')+','),'}',
    'pub fn bank(base:usize,limit:usize,config:usize,stride:usize,mut read:impl FnMut(usize)->Option<usize>)->Option<Bank>{',
    ...declarations,'Some(Bank{'+fields.map(([name,id])=>name+':'+id).join(',')+'})','}',''].join('\n');
}
