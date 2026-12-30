// Compile the public decoder's SSA dependencies into the board ABI.
// Roles are GGUF boundary names. Only addressed edges imply a dependency.
import assert from 'node:assert/strict';

const unique=items=>[...new Set(items)];
const union=(...groups)=>unique(groups.flat());
const minus=(a,...rest)=>a.filter(x=>!rest.some(b=>b.includes(x)));
const same=(...groups)=>groups[0].filter(x=>groups.every(g=>g.includes(x)));
function only(xs) {
  assert.equal(xs.length,1,'ambiguous decoder edge');
  return xs[0];
}
export function symbol(role) {
  const id=role.replace(/\.weight$/,'').replaceAll('.','_');
  assert.match(id,/^[a-z][a-z0-9_]*$/);
  return id;
}
function inspect(p) {
  const nodes=p.plan.map((v,i)=>({...v,i,op:JSON.parse(v.meaning).primitive,weights:[]}));
  const byKey=new Map(nodes.map(n=>[n.key,n]));
  assert.equal(byKey.size,nodes.length,'aliased value');
  const named=op=>nodes.filter(n=>n.op===op);
  const step=op=>only(named(op));
  const arg=(n,index=0)=>nodes[n.deps[index]];
  for(const port of p.ports) {
    for(const use of port.uses) {
      const n=byKey.get(use.key);
      assert.ok(n && n.operation===use.operation && n.sources.includes(port.key),'unbound port use');
      n.weights.push(port.role);
    }
  }
  const sources=new Set([...p.inputs,...p.ports].map(x=>x.key));
  const used=new Set();
  for(const n of nodes) {
    assert.ok(n.sources.every(s=>sources.has(s)),'unbound value');
    if(n.select) assert.ok(sources.has(n.select.indices),'unbound selection');
    assert.ok(n.deps.every(i=>Number.isSafeInteger(i)&&i>=0&&i<n.i),'unordered dependency');
    for(const j of n.deps)used.add(j);
    sources.add(n.key);
    n.closure=union(...n.deps.map(j=>nodes[j].closure),n.weights);
  }
  for(const s of p.successors)used.add(s.step);
  used.add(nodes.at(-1).i);
  assert.equal(used.size,nodes.length,'unreachable operation');
  const state=union(...p.successors.map(s=>nodes[s.step].closure));
  const end=nodes.at(-1);
  const all=union(state,end.closure);
  assert.deepEqual([...all].sort(),p.ports.map(w=>w.role).sort(),'unreachable operand');
  return {all:p.ports.map(w=>w.role),state,nodes,named,step,end,arg};
}

function stage(g) {
  const {nodes,step,arg,end,state}=g;
  const residual=only(end.deps.map(j=>nodes[j]).filter(n=>n.op==='add'));
  const top=step('top'), probabilities=arg(top), router=arg(probabilities);
  assert.equal(probabilities.op,'softmax');
  assert.equal(router.op,'dot');
  assert.deepEqual(step('renormalize').deps,[probabilities.i,top.i]);
  const selected=nodes.filter(n=>n.select);
  for(const n of selected) {
    assert.equal(n.op,'dot');
    assert.equal(n.select.indices,top.key,'inconsistent expert selection');
    assert.ok(n.deps.includes(top.i));
  }
  // The gate is identified by the sigmoid use of its product, the up
  // projection by the second use of the same input, the down by dataflow.
  const input=arg(router);
  const projections=nodes.filter(n=>n.op==='dot' && n.i>router.i);
  function expert(routed) {
    const dots=projections.filter(n=>!!n.select===routed);
    const down=only(dots.filter(n=>arg(n)!==input));
    const product=arg(down);
    assert.equal(product.op,'mul');
    const up=only(dots.filter(n=>product.deps.includes(n.i)));
    const silu=only(product.deps.map(i=>nodes[i]).filter(n=>n!==up));
    const gate=only(dots.filter(n=>silu.deps.includes(n.i)));
    assert.equal(silu.op,'mul');
    assert.ok(silu.deps.some(i=>nodes[i].op==='sigmoid' && arg(nodes[i])===gate));
    return [gate,up,down].map(n=>only(n.weights));
  }
  const routed=expert(true), dense=expert(false);
  const extra=only(minus(projections.flatMap(n=>n.weights),routed,dense));
  // Only fuse a closed rank reduction. The selected down output and
  // normalized coefficients have a single consumer. The shared projection
  // and sigmoid form the trailing term, after every selected contribution.
  const gains=step('renormalize');
  const byWeight=w=>only(projections.filter(n=>n.weights.includes(w)));
  const referenced=n=>nodes.filter(m=>m.deps.includes(n.i));
  const down=byWeight(routed.at(-1));
  const weighted=only(referenced(gains));
  assert.equal(weighted.op,'reduceWeighted');
  assert.deepEqual(weighted.deps,[down.i,gains.i],'misbound rank reduction');
  for(const producer of [down,gains])assert.equal(only(referenced(producer)),weighted);
  const gate=only(referenced(byWeight(extra)));
  assert.equal(gate.op,'sigmoid');
  const last=only(referenced(gate)), join=only(referenced(weighted));
  assert.equal(last.op,'mul');
  assert.deepEqual(last.deps,[byWeight(dense.at(-1)).i,gate.i]);
  assert.equal(join.op,'add');
  assert.deepEqual(join.deps,[weighted.i,last.i],'reordered mixture');
  const terms=[only(router.weights),extra];
  const feed=minus(input.closure,residual.closure);
  const values=minus(residual.closure,state);
  assert.deepEqual(union(state,values,feed,terms,routed,dense).sort(),[...g.all].sort());
  return {state,values,feed,terms,routed,dense};
}

// Project each logical kernel input from its consumer and causal cut.
// No checkpoint spelling or layer ordinal participates in this mapping.
function operands(g,shared) {
  const {condition:c,recurrent:r,indexed:a}=g;
  const cut=(node)=>minus(node.closure,shared);
  const signed=c.step('signedRootGate');
  const table=c.step('lookup');
  const key=only(c.named('dot').filter(n=>signed.closure.includes(only(n.weights))));
  const value=only(c.named('dot').filter(n=>n!==key));
  const norm=c.named('mul').filter(n=>n.weights.length);
  const keyed=only(norm.filter(n=>signed.closure.includes(only(n.weights))&&n.closure.includes(only(key.weights))));
  const query=only(norm.filter(n=>signed.closure.includes(only(n.weights))&&n!==keyed));
  const branch=only(norm.filter(n=>n!==query&&n!==keyed));
  const convolution=r.step('conv');
  const channels=only(minus(cut(convolution),convolution.weights));
  const bias=only(r.named('add').filter(n=>n.weights.length));
  const decay=only(r.named('mul').filter(n=>n.deps.some(i=>r.nodes[i].op==='softplus')));
  const gates=only(minus(cut(bias),bias.weights));
  const stateNorm=only(r.named('rms').filter(n=>n.weights.length));
  const output=p=>only(stage(p).values.filter(w=>p.named('dot').some(n=>n.weights.includes(w))
    && !p.named('rms').some(n=>n.closure.includes(w)&&n.weights.length)));
  const append=a.step('append'), pool=a.step('poolKeys');
  const poolQuery=a.arg(a.step('selectPools'));
  const q=a.arg(a.step('scaledDot')),k=a.arg(append),v=a.arg(append,1);
  const normalized=node=>{
    const norm=only(a.named('rms').filter(n=>n.weights.length&&node.closure.includes(only(n.weights))));
    return [only(minus(cut(node),norm.weights)),only(norm.weights)];
  };
  const [queryDot,queryNorm]=normalized(q),[keyDot,keyNorm]=normalized(k);
  const [queryPool,queryPoolNorm]=normalized(poolQuery);
  const core={embedding:only(g.input.all),vocabulary:only(g.readout.end.weights),
    lookup:only(table.weights),conditionKey:only(key.weights),conditionValue:only(value.weights),
    conditionKeyNorm:only(keyed.weights),conditionQueryNorm:only(query.weights),
    conditionBranchNorm:only(branch.weights),conditionKernel:only(c.step('conv').weights),
    channels,gates,bias:only(bias.weights),decay:only(decay.weights),
    recurrenceKernel:only(convolution.weights),stateNorm:only(stateNorm.weights),
    stateOutput:output(r),queryDot,queryNorm,keyDot,keyNorm,valueDot:only(cut(v)),
    poolKey:only(minus(cut(pool),pool.weights)),poolNorm:only(pool.weights),
    queryPool,queryPoolNorm,attentionOutput:output(a)};
  return Object.fromEntries(Object.entries(core).map(([k,v])=>[k,symbol(v)]));
}

export function relationships(programs,rank,identity) {
  const g=Object.fromEntries(Object.entries(programs).map(([k,p])=>[k,inspect(p)]));
  const stages=Object.entries(g).filter(([,p])=>p.named('top').length);
  const variants=Object.fromEntries(stages.map(([k,p])=>[k,stage(p)]));
  const bodies=Object.values(variants);
  const [base]=bodies;
  for(const k of ['terms','feed','routed','dense'])
    for(const b of bodies)assert.deepEqual(b[k],base[k],'inconsistent stage '+k);
  const shared=same(...bodies.map(b=>b.state));
  const global=only(g.condition.step('lookup').weights);
  const reads={
    prepared:union(g.condition.all,shared),
    updated:minus(union(...bodies.map(b=>b.state)),shared),
    attentionValues:union(...bodies.map(b=>b.values)),
    feedInput:base.feed,terms:base.terms,
    ...Object.fromEntries(['gate','up','operand'].map((k,i)=>[k,[base.routed[i],base.dense[i]]]))
  };
  const pool=g.indexed.step('poolKeys');
  const boundaries={EMBED:g.input.all,HEAD:minus(g.readout.all,g.readout.end.weights),
    PREDICT:g.readout.end.weights,RESTORE:pool.weights,CHECK_DELTA:g.recurrent.step('conv').weights};
  assert.equal(g.winner.end.op,'argmax');
  const conditional=union(g.input.all,[global],pool.weights,
    minus(variants.indexed.values,variants.attention.values));
  const abi=groups=>Object.fromEntries(Object.entries(groups).map(([key,list])=>[key,list.map(symbol)]));
  const roles=union(...Object.values(g).map(p=>p.all));
  assert.equal(unique(roles.map(symbol)).length,roles.length,'port collision');
  const {routed,dense,terms}=base;
  const layout={input:[...g.input.all,global],condition:minus(g.condition.all,[global]),
    readout:g.readout.all,variants:Object.fromEntries(stages.map(([key,p])=>[key,
      [...minus(p.all,routed,dense,[terms[1]]),routed,terms[1],...dense]]))};
  const inputs=operands(g,shared);
  const mapped=[...Object.values(inputs),...union(shared,base.feed,routed,dense,terms,boundaries.HEAD).map(symbol)];
  assert.deepEqual(mapped.sort(),roles.map(symbol).sort(),'incomplete kernel binding');
  return {inputs,definitions:Object.fromEntries(Object.entries(programs).map(([key,p])=>[key,{
    definition:p.definition,program:identity(JSON.parse(JSON.stringify(p))),operations:p.plan.length
  }])),rank:rank.key,rankProgram:identity(rank.rust),layout,
    reads:abi(reads),boundaries:abi(boundaries),conditional:conditional.map(symbol),
    ports:roles.map(symbol).sort(),groups:abi({routed,dense,terms,attention:shared,feed:base.feed})};
}
