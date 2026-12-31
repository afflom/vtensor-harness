// A producer yields a sequence indexed by a coordinate. A sibling result of
// the coordinate source supplies its factors. When their exclusive consumer
// folds the pair in order, that edge can carry the ordered prefix instead.
// No extent, operation name, argument slot or graph declaration order selects
// the join. The crossed wire is valid only under a certified ordered fold.
import assert from 'node:assert/strict';
import {lower} from './workloads.mjs';

function fields(value,names){
  assert.ok(value && typeof value==='object' && !Array.isArray(value));
  assert.deepEqual(Object.keys(value).sort(),names.split(' ').sort(),'invalid fold interface');
}
function identifier(value){
  assert.ok(typeof value==='string' && /^[a-zA-Z][a-zA-Z0-9_]*$/.test(value),'invalid fold symbol');
}
function single(xs){
  assert.equal(xs.length,1,'missing or ambiguous reduction dependency');
  return xs[0];
}

export function scheduleFold(graph,rule,order){
  fields(rule,'ports borrow inputs output observation reduction');
  const {ports,borrow,inputs,output,observation,reduction}=rule;
  fields(reduction,'coordinate value factor carry domain transition');
  const {coordinate,value,factor,carry,domain,transition}=reduction;
  assert.deepEqual(domain,order.address,'fold coordinate domain mismatch');
  assert.equal(transition,order.transition,'different fold law');
  assert.deepEqual(order.address,[...order.partition,order.axis]);
  assert.ok(order.address.every(x=>typeof x==='string'&&x.length));
  assert.equal(new Set(order.address).size,order.address.length);
  assert.equal(order.delivery,'ascending');
  assert.equal(order.ownership,'moveFirst');
  assert.equal(order.settlement,'afterLast');
  assert.deepEqual(order.available.slice(1).sort(),['predecessor','producer']);
  assert.equal(order.available[0],'max');
  identifier(observation);
  assert.ok(ports&&typeof ports==='object'&&!Array.isArray(ports));
  const operations=structuredClone(ports);
  const types=new Set();
  for(const [name,op] of Object.entries(operations)){
    identifier(name);
    fields(op,'args returns');
    assert.ok(Array.isArray(op.args)&&Array.isArray(op.returns)&&op.returns.length);
    for(const t of [...op.args,...op.returns]){identifier(t);types.add(t)}
  }
  identifier(carry);
  assert.ok(!types.has(carry),'carry aliases a logical value');
  assert.ok(Array.isArray(borrow)&&new Set(borrow).size===borrow.length&&borrow.every(t=>types.has(t)));
  const linear=[coordinate,value,factor];
  assert.ok(new Set(linear).size===linear.length&&linear.every(t=>types.has(t)&&!borrow.includes(t)),
    'fold requires exclusive coordinate, contribution and factor');
  assert.ok(borrow.every(t=>inputs.includes(t)),'borrowed result outside input grant');
  const before=lower(graph,{operations,types,copy:borrow});
  assert.deepEqual([...before.keys()],[observation]);
  const original=before.get(observation);
  assert.deepEqual(original.inputs,inputs);
  assert.equal(original.root,output);
  assert.deepEqual([...new Set(original.calls)].sort(),Object.keys(operations).sort(),'unused fold capability');

  assert.ok(!linear.includes(output)&&!inputs.some(t=>linear.includes(t)),'fold escapes its scope');
  const issued=structuredClone(graph);
  const definitions=new Map(),users=new Map(),dependencies=[];
  const records=issued.nodes.map(([outputs,op,...args],index)=>{
    const signature=operations[op];
    const row={outputs,op,args,index,signature};
    outputs.forEach((key,i)=>definitions.set(key,{row,type:signature.returns[i]}));
    args.forEach((key,i)=>{
      if(!users.has(key))users.set(key,[]);
      users.get(key).push({row,i});
    });
    return row;
  });
  // Check the logical edges before changing a signature shared by many calls.
  const streams=new Set(),settlements=new Set(),consumed=new Set();
  for(const [key,{row:source,type}] of definitions){
    if(type!==value)continue;
    const {row:join}=single(users.get(key)??[]);
    const operand=(row,t)=>single(row.args.filter((_,i)=>row.signature.args[i]===t));
    assert.equal(operand(join,value),key);
    const gain=operand(join,factor);
    const index=operand(source,coordinate);
    const dispatch=definitions.get(index)?.row;
    assert.ok(dispatch && dispatch===definitions.get(gain)?.row,'unrelated fold coordinates');
    assert.equal(single(users.get(index)).row,source);
    assert.equal(single(users.get(gain)).row,join);
    assert.ok(!consumed.has(join),'ambiguous settlement');
    consumed.add(join);
    streams.add(source.op);
    settlements.add(join.op);
    dependencies.push({source,join,gain});
  }
  assert.ok(dependencies.length,'undisclosed reduction');
  for(const t of [coordinate,factor])
    assert.equal([...definitions.values()].filter(port=>port.type===t).length,dependencies.length,
      'unpaired coordinate or factor');
  for(const row of records){
    if(settlements.has(row.op))assert.ok(consumed.has(row),'partial settlement');
  }
  for(const {source,join,gain} of dependencies){
    assert.ok(!settlements.has(source.op),'overlapping fold roles');
    issued.nodes[source.index].push(gain);
    issued.nodes[join.index]=[join.outputs,join.op,...join.args.filter(k=>k!==gain)];
  }
  for(const name of streams){
    const op=operations[name];
    single(op.returns.filter(t=>t===value));
    op.returns=op.returns.map(t=>t===value?carry:t);
    op.args.push(factor);
  }
  for(const name of settlements){
    const op=operations[name];
    op.args=op.args.filter(t=>t!==factor).map(t=>t===value?carry:t);
  }
  const result=lower(issued,{operations,types:[...types,carry],copy:borrow}).get(observation);
  assert.deepEqual(result.calls,original.calls,'changed physical issue order');
  assert.equal(result.root,output);
  return {source:'macro_rules! '+observation+result.source,issued,operations};
}
