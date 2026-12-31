// Compile an admitted, immutable dependency graph into straight-line provider
// calls. Model port names never become Rust expressions. The trusted ABI owns
// method symbols, argument order, copyability and failure semantics.
import assert from 'node:assert/strict';

function fields(obj, expected) {
  assert.ok(obj && typeof obj === 'object' && !Array.isArray(obj));
  assert.deepEqual(Object.keys(obj).sort(), [...expected].sort());
}
function entries(obj) {
  assert.ok(obj && typeof obj === 'object' && !Array.isArray(obj));
  const pairs = Object.entries(obj);
  assert.ok(pairs.length, 'empty interface');
  return pairs;
}
function symbol(name) {
  assert.equal(typeof name, 'string');
  assert.match(name, /^[A-Za-z][A-Za-z0-9_]*$/);
  return name;
}
export function lower(graph, abi) {
  fields(graph,['inputs','nodes','observations']);
  assert.ok(Array.isArray(graph.nodes));
  const ports = new Map(), inputs = entries(graph.inputs).sort(([a],[b])=>a<b?-1:a>b?1:0);
  const copyable = new Set(abi.copy);
  const types = new Set(abi.types);
  function define(name, type, owner) {
    assert.ok(types.has(type), 'unknown type');
    assert.ok(!ports.has(symbol(name)), 'multiple definitions');
    ports.set(name,{owner,type});
  }
  for (const [name,type] of inputs) define(name,type,null);
  // Declare all producers before resolving edges. Source order has no force.
  const nodes = graph.nodes.map(row=>{
    assert.ok(Array.isArray(row));
    const [outputs,op,...args] = row;
    assert.ok(Object.hasOwn(abi.operations,symbol(op)), 'ungranted operation');
    const call = abi.operations[op];
    assert.ok(Array.isArray(outputs) && outputs.length > 0);
    assert.equal(outputs.length,call.returns.length,'result arity');
    assert.equal(args.length,call.args.length,'argument arity');
    const node={op,call,args,outputs};
    outputs.forEach((out,i)=>define(out,call.returns[i],node));
    return node;
  });
  function port(name) {
    assert.ok(ports.has(symbol(name)), 'unbound dependency');
    return ports.get(name);
  }
  for(const {args,call} of nodes)
    args.forEach((arg,i)=>assert.equal(port(arg).type,call.args[i],'incompatible port'));

  // Visit only the ordered dependency closure of each observation. The
  // explicit stack supports deep graphs without recursive host calls.
  const reachable=new Set(), result=new Map(), usedInputs=new Set();
  for(const [observation,root] of entries(graph.observations)) {
    symbol(observation);
    const ready=new Set(), visiting=new Set(), stack=[root], used=new Set();
    while(stack.length) {
      const key=stack.pop();
      if(typeof key!=='string') {
        visiting.delete(key);
        ready.add(key);
        reachable.add(key);
        continue;
      }
      const {owner,type}=port(key);
      assert.ok(!visiting.has(owner),'cyclic dependency');
      if(used.has(key)) {
        assert.ok(copyable.has(type),'multiple owners for linear value');
        continue;
      }
      used.add(key);
      if(!owner) {
        usedInputs.add(key);
      } else if(!ready.has(owner)) {
        visiting.add(owner);
        stack.push(owner);
        for(let i=owner.args.length;i>0;) stack.push(owner.args[--i]);
      }
    }
    const slots=new Map(), memo=new Map(), calls=[],bindings=[], code=[], accesses=[];
    let serial=0;
    const fresh=()=> '_v'+serial++;
    const params=inputs.map(([key],i)=>{
      slots.set(key,fresh());
      if(used.has(key)) code.push('let '+slots.get(key)+' = $p'+i+';');
      return '$p'+i+':expr';
    });
    for(const node of ready) {
      const {args,call,outputs,op}=node;
      const operands=args.map(key=>slots.get(key));
      const shared=call.pure && call.returns.every(type=>copyable.has(type));
      const key=shared && JSON.stringify([call.fold?.identity??op,operands]);
      let ids=shared && memo.get(key);
      if(!ids) {
        ids=outputs.map(fresh);
        const pattern=ids.length===1?ids[0]:'('+ids.join(',')+')';
        // A multi-result operation can have live state and a dead readout.
        // Only demanded result edges contribute logical operand rights.
        const indices=outputs.flatMap((key,i)=>used.has(key)?[i]:[]);
        const live=indices.map(i=>call.returns[i]);
        const grants=abi.receiver?indices.map(i=>{
          assert.ok(Object.hasOwn(call,'grants')&&Object.hasOwn(call.grants,i),'missing operand contract');
          return call.grants[i];
        }):[];
        const reads=[...new Set(grants.flatMap(g=>g.reads))];
        const invokes=[...new Set(grants.flatMap(g=>g.invokes))];
        accesses.push({op,live,indices,reads,invokes});
        const receiver=abi.receiver ? abi.receiver(reads) : '($host)';
        const target=call.fold ? call.fold.symbol : receiver+'.'+op;
        const check=call.fold ? '.ok_or("numerical overflow")?' : call.fallible?'?':'';
        code.push('let '+pattern+' = '+target+'('+operands.join(',')+')'+check+';');
        calls.push(op);
        if(abi.frame)bindings.push({op,operands,ids});
        if(shared) memo.set(key,ids);
      }
      outputs.forEach((out,i)=>slots.set(out,ids[i]));
    }
    if(abi.frame) code.unshift("(|| -> Result<_, &'static str> {");
    code.push(abi.frame?'Ok('+slots.get(root)+')})()':slots.get(root));
    const source=' { ($host:ident,'+params.join(',')+') => {{\n'+code.join('\n')+'\n}}; }\n';
    const demand=abi.frame?{bindings,answer:slots.get(root)}:{};
    result.set(observation,{source,calls,accesses,...demand,root:port(root).type,inputs:inputs.map(([,type])=>type)});
  }
  assert.equal(reachable.size,nodes.length,'operation without observation');
  assert.equal(usedInputs.size,inputs.length,'input without observation');
  return result;
}
