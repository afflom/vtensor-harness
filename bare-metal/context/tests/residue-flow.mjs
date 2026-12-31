// Independent reconstruction from admitted wire layouts and read incidences.
// No import from the residue emitter or the physical instruction adapters.
import assert from 'node:assert/strict';

export function residueFlow(bind,authority,model,provider,plan){
  const {residues:law,representations,contractions}=model.execution;
  assert.equal(plan.decoder,model.modelKappa);
  const {projection}=provider.execution;
  const {artifacts}=plan;
  const file=name=>{
    const ref=artifacts[name];
    assert.match(ref.address,/^blake3:[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(ref.bytes)&&ref.bytes>0);
    return ref;
  };
  const domain=bind('residue.domain',{model:plan.decoder,domain:law.domain,coordinates:law.coordinates,
    dimensions:law.dimensions,ownership:law.ownership,overflow:law.overflow,realization:law.realization},[authority]);
  const readers=[];
  const axes=law.coordinates;
  const [request,lane]=law.expression.free;
  assert.deepEqual(axes.map(k=>law.dimensions[k]),['coefficient groups','gains per group','quotient','ordered lanes']);
  assert.equal(axes.at(-1),lane);
  const operands=new Map([['activation',[request,...axes]],['weight',axes],['gain',axes.slice(0,2)]]);
  const assigned=new Set();
  let next=0;
  function resolve([op,...args],scope){
    const id='residue.expression.'+next++;
    if(op==='read'){
      const [name,...indices]=args;
      assert.ok(operands.has(name)&&!assigned.has(name)&&indices.every(a=>scope.has(a)));
      assert.deepEqual(indices,operands.get(name));
      assigned.add(name);
      return bind(id,{op,name,indices},[domain]);
    }
    assert.equal(args.length,2);
    if(op==='sum'){
      const [a,t]=args;
      assert.ok(!scope.has(a)&&axes.includes(a));
      return bind(id,{op,a},[resolve(t,new Set([...scope,a]))]);
    }
    assert.equal(op,'mul');
    return bind(id,{op},args.map(t=>resolve(t,scope)));
  }
  const root=resolve(law.expression.value,new Set(law.expression.free));
  assert.equal(assigned.size,operands.size);
  // Recover the specialization independently of the compiler's shape and
  // strides. A view binds one whole contiguous fiber of each operand.
  function view(layout,physical){
    if(!Object.hasOwn(law.realization,'coordinates'))return physical;
    assert.equal(law.realization.coordinates,'specialize immutable axes');
    const sizes=new Map();
    let factors;
    function visit(nodes,extent){
      for(const [key,n,fields] of nodes){
        assert.ok(Number.isSafeInteger(n)&&n>0);
        if(fields){
          if(sizes.has(key))assert.equal(sizes.get(key),n);
          sizes.set(key,n);
          visit(fields,extent*n);
        }else if(key==='factor'){
          assert.equal(factors,undefined);
          factors=extent;
        }
      }
    }
    visit(layout.fields,1);
    const shape=layout.order.map(key=>sizes.get(key));
    const width=shape.pop();
    const count=shape.reduce((x,y)=>x*y,1);
    if(layout.factor){
      assert.equal(factors,undefined);
      assert.equal(layout.factor[0],'join');
      factors=sizes.get(layout.axis)*(layout.factor.length-1);
    }
    assert.ok(Number.isSafeInteger(width)&&Number.isSafeInteger(count)&&Number.isSafeInteger(factors));
    assert.equal(factors%count,0);
    const views=Array.from({length:count},(_,group)=>({
      group,activation:group*width,gain:group*factors/count
    }));
    return bind('residue.view.'+readers.length,{views,program:file('residues')},[physical,root]);
  }
  for(const [wire,method] of Object.entries(projection.binding).sort()){
    const {packet,reduction}=projection.domain.consumers[method];
    const fold=contractions.equations[reduction];
    if(!Object.values(fold.state).some(field=>field.domain==='residues'))continue;
    const layout=representations.affine[method]??representations.vectors[method];
    assert.ok(layout.planes.length);
    const physical=bind('residue.layout.'+readers.length,{tag:projection.domain.wire[wire],layout,
      fields:file('fields')},[domain]);
    const activation=bind('residue.packet.'+readers.length,{packet,expression:model.execution.activations.equations[packet],
      source:file('packets')},[domain]);
    assert.ok(model.execution.activations.equations[packet]);
    readers.push(bind('residue.fold.'+readers.length,{reduction,fold},[root,view(layout,physical),activation]));
  }
  assert.ok(readers.length);
  return bind('residue.linked',{execution:file('residues'),result:file('rows'),flow:contractions.flow},readers);
}
