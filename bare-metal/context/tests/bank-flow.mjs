// Independent derivation from the consumer ABI. Invert the address graph
// from its observations. No invocation of the layout compiler.
import assert from 'node:assert/strict';

export function bankFlow(bind,execution,platform,artifact){
  const {bank,memory,bankProjection:{nodes,exports:ports}}=execution;
  const root=bind('bank.schema',{bank,segment:memory.bankSegment,alignment:memory.alignment},[platform]);
  const terms=new Map(nodes.map(x=>[x.id,x]));
  assert.equal(terms.size,nodes.length);
  const reached=new Set();
  function consume(id,kind){
    const term=terms.get(id);
    assert.equal(term?.op,kind,'wrong physical effect at '+id);
    assert.equal(term.args.length,2);
    reached.add(id);
    return term.args;
  }
  // Recover the words immediately before each variable vector. A load
  // must use the very interval whose end was established by advance.
  function vector(name,unit){
    const [start,end]=consume(ports[name],'view');
    const [origin,size]=consume(end,'advance');
    assert.equal(origin,start);
    const [count,width]=unit==='word'?consume(size,'multiply'):[size,'byte'];
    assert.equal(width,unit);
    const [before,after]=consume(count,'load');
    assert.equal(after,start);
    assert.deepEqual(consume(start,'advance'),[before,'word']);
    return {before,end,count};
  }
  const payload=vector('payload','byte');
  const devices=vector('devices','byte');
  const lanes=vector('affinities','word');
  assert.equal(payload.end,ports.input);
  assert.equal(devices.end,payload.before);
  assert.equal(lanes.end,devices.before);
  const [config,stop]=consume(ports.configuration,'view');
  assert.equal(stop,lanes.before);
  assert.deepEqual(consume(stop,'advance'),[config,'config']);
  assert.deepEqual(consume(config,'advance'),['base','word']);
  assert.deepEqual(consume(ports.secondary,'align'),[ports.input,'alignment']);
  const [start,area]=consume(ports.heap,'advance');
  assert.equal(start,ports.secondary);
  const [workers,stride]=consume(area,'multiply');
  assert.equal(stride,'stride');
  assert.deepEqual(consume(workers,'remove'),[lanes.count,'primary']);
  const final=nodes.at(-1).id;
  assert.deepEqual(consume(final,'strict'),[ports.heap,'limit']);
  assert.equal(reached.size,terms.size,'orphaned physical computation');
  const environment=['base','config','word','alignment','stride','limit','primary'];
  const ready=new Map(environment.map(k=>[k,root]));
  const barriers=[];
  for(const node of nodes){
    assert.ok(!ready.has(node.id)&&node.args.every(k=>ready.has(k)),'unavailable boot input');
    const needs=new Set(node.args.map(k=>ready.get(k)));
    if(node.op==='advance')needs.add(root);
    const step=bind('bank.term.'+node.id,node,[...needs]);
    ready.set(node.id,step);
    if(node.op==='view'||node.op==='strict')barriers.push(step);
  }
  return bind('bank.published',{ports,artifact},barriers);
}
