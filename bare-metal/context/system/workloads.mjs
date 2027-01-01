// Compile an admitted, immutable dependency graph into straight-line provider
// calls. Model port names never become Rust expressions. The trusted ABI owns
// method symbols, argument order, copyability and failure semantics.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pathToFileURL} from 'node:url';
const {observe,rights}=await import(pathToFileURL(resolve(process.env.HARNESS||fileURLToPath(new URL('../../../',import.meta.url)),
  'prism/obligations/observation.mjs')));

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
  const sources=entries(graph.inputs).sort(([a],[b])=>a<b?-1:a>b?1:0);
  const types=new Set(abi.types);
  for(const [name,type] of sources){
    symbol(name);
    assert.ok(types.has(type),'unknown type');
  }
  const producers=graph.nodes.map(row=>{
    assert.ok(Array.isArray(row));
    const [results,operation,...inputs]=row;
    assert.ok(Object.hasOwn(abi.operations,symbol(operation)),'ungranted operation');
    assert.ok(Array.isArray(results));
    for(const id of [...results,...inputs])symbol(id);
    const call=abi.operations[operation];
    assert.ok(call.returns.every(type=>types.has(type)),'unknown type');
    const {args,returns,pure,grants,fallible,fold,authority,passive}=call;
    if(fold){
      assert.equal(fold.symbol,'fold_'+fold.identity.slice('blake3:'.length),'unbound checked operation');
      assert.ok(!fallible,'ambiguous failure contract');
    }
    if(abi.receiver)
      for(const i of returns.keys())assert.ok(grants&&Object.hasOwn(grants,i),'missing operand contract');
    return {results,operation,inputs,signature:{args,returns,pure,grants,fallible,authority,passive,checked:!!fold,law:fold?.identity}};
  });
  const reachable=new Set(),usedInputs=new Set(),result=new Map();
  for(const [observation,root] of entries(graph.observations)){
    symbol(observation);symbol(root);
    const plan=observe({sources,producers,roots:[root],copy:abi.copy});
    for(const producer of plan.producers)reachable.add(producer);
    const {steps,outputs}=plan.manifest;
    const access=[],bindings=[],code=[];
    const id=n=>'_v'+n;
    const params=sources.map(([name],i)=>{
      if(plan.used.has(name)){
        usedInputs.add(name);
        code.push('let '+id(i)+' = $p'+i+';');
      }
      return '$p'+i+':expr';
    });
    for(const {operation:op,inputs,results,indices} of steps){
      const call=abi.operations[op];
      const live=indices.map(i=>call.returns[i]);
      const {reads,invokes}=abi.receiver?rights(indices,call):{reads:[],invokes:[]};
      access.push({op,live,indices,reads,invokes});
      const receiver=abi.receiver?abi.receiver(reads,indices):'($host)';
      const target=call.fold?call.fold.symbol:receiver+'.'+op;
      const check=call.fold?'.ok_or("numerical overflow")?':call.fallible?'?':'';
      const operands=inputs.map(id),ids=results.map(id);
      // Unobserved tuple fields must expire at the producing statement.
      // A live sibling never inherits their grant or extends their lifetime.
      const places=ids.map((name,i)=>!indices.includes(i)&&call.passive?.includes(i)?'_':name);
      const pattern=places.length===1?places[0]:'('+places.join(',')+')';
      code.push('let '+pattern+' = '+target+'('+operands.join(',')+')'+check+';');
      if(abi.frame)bindings.push({op,operands,ids});
    }
    const answer=id(outputs[0]);
    if(abi.frame)code.unshift("(|| -> Result<_, &'static str> {");
    code.push(abi.frame?'Ok('+answer+')})()':answer);
    const source=' { ($host:ident,'+params.join(',')+') => {{\n'+code.join('\n')+'\n}}; }\n';
    const frame=abi.frame?{bindings,answer}:{};
    result.set(observation,{source,calls:steps.map(s=>s.operation),accesses:access,...frame,
      root:plan.types[0],inputs:sources.map(([,type])=>type),observation:plan.key});
  }
  assert.equal(reachable.size,producers.length,'operation without observation');
  assert.equal(usedInputs.size,sources.length,'input without observation');
  return result;
}
