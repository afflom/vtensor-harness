// Resolve an ordered product of state effects against the original SSA
// producers. Neither physical records nor textual field names imply effects.
import assert from 'node:assert/strict';

const names=x=>Object.keys(x).sort();
function exact(x,keys){
  assert.ok(x&&typeof x==='object'&&!Array.isArray(x));
  assert.deepEqual(names(x),keys.split(' ').sort(),'incomplete successor interface');
}
function label(s){
  assert.ok(typeof s==='string'&&/^[a-zA-Z][a-zA-Z_0-9]*$/.test(s),'invalid successor symbol');
  return s;
}
function own(record,key){
  assert.ok(Object.hasOwn(record,label(key)),'unknown successor binding '+key);
  return record[key];
}
function unique(array){
  assert.equal(new Set(array).size,array.length,'multiple owners');
  return array;
}

// An extension may use a common prefix only if the typed effects, state
// coordinates and payload sources coincide, in order. The observations'
// original SSA occurrences are retained independently for verification.
export function resolveEffects(runtime,plans,domain){
  exact(domain,'records effects');
  const {effects,records}=domain;
  const {sequence,changes,successors}=runtime;
  assert.deepEqual(names(records),names(changes),'unbound state product');
  const roots=Object.keys(plans).filter(k=>plans[k].successors.length).sort();
  assert.deepEqual(names(successors),roots);
  const required={[sequence.prelude]:sequence.prelude,...sequence.steps};
  assert.deepEqual(names(required),roots,'missing causal program');
  const consumed=new Set(),arms=new Map(),writes=[];
  for(const owner of roots){
    const program=plans[owner],expected=successors[owner];
    const actions=[],inputs=new Set(),fields=new Set(),ports=new Set();
    const variant=required[owner],record=own(records,variant);
    const bindings=own(record.bindings,owner);
    const ops=[];
    for(const {input,step} of program.successors){
      assert.ok(Number.isSafeInteger(input)&&Number.isSafeInteger(step));
      const slot=program.inputs[input],node=program.plan[step];
      assert.ok(slot&&node&&slot.kind==='state'&&slot.index===input&&slot.type===node.type,
        'incompatible successor type');
      assert.ok(!inputs.has(input),'multiple state writers');
      inputs.add(input);
      const op=JSON.parse(node.meaning).primitive;
      ops.push(op);
      const id=own(bindings,op),effect=own(effects,id);
      exact(effect,'operation state realization operands');
      assert.equal(effect.operation,node.operation,'unverified operation');
      assert.equal(effect.state,slot.type,'incompatible effect state');
      consumed.add(id);
      const args=own(expected,op);
      assert.ok(Array.isArray(args));
      assert.deepEqual(args,effect.operands,'reordered effect operands');
      const target=label(effect.realization.target);
      assert.ok(!ports.has(target),'duplicate physical writer');
      ports.add(target);
      for(const arg of args){
        assert.ok(!fields.has(label(arg)),'duplicate recorded value');
        fields.add(arg);
      }
      actions.push({input,action:id,target,args});
      writes.push([owner,input,step,slot.key,node.key,node.operation,node.sources,id,args]);
    }
    unique(ops);
    assert.deepEqual(names(bindings),ops.sort());
    assert.deepEqual(names(expected),ops);
    arms.set(owner,{actions,fields:[...fields]});
  }
  assert.deepEqual([...consumed].sort(),names(effects),'unresolved physical effect');
  const products=[];
  for(const [key,r] of Object.entries(records)){
    exact(r,'selector bindings base refinements payload guards');
    const owners=Object.keys(required).filter(k=>required[k]===key);
    assert.deepEqual(names(r.bindings),owners.sort());
    assert.deepEqual(unique([r.base,...r.refinements.map(v=>v.program)]).sort(),owners);
    const base=arms.get(r.base);
    const fields=[...base.fields],branches=[];
    for(const extension of r.refinements){
      exact(extension,'program when');
      const full=arms.get(extension.program);
      assert.deepEqual(full.actions.slice(0,base.actions.length),base.actions,
        'incompatible state prefix');
      const suffix=full.actions.slice(base.actions.length);
      assert.ok(suffix.length,'empty state extension');
      const extra=suffix.flatMap(a=>a.args);
      fields.push(...extra);
      branches.push({when:label(extension.when),suffix,extra});
    }
    unique(branches.map(b=>b.when));
    const layout=own(changes,key);
    assert.deepEqual([...unique(fields)].sort(),names(layout),'unconsumed transition payload');
    assert.deepEqual(names(r.payload),names(layout));
    const columns=Object.entries(layout).map(([field,shape])=>{
      const {mode,domain:expected,parts}=r.payload[field];
      exact(r.payload[field],'mode domain parts');
      assert.deepEqual(shape,expected,'incompatible state representation');
      assert.equal(shape.length,2);
      assert.ok(['copy','move','join'].includes(mode),'unknown ownership');
      assert.ok(Array.isArray(parts)&&parts.length>0&&parts.every(label));
      if(mode!=='join')assert.equal(parts.length,1);
      return {field,mode,shape,parts};
    });
    unique(columns.flatMap(c=>c.parts));
    products.push({key,selector:r.selector,columns,fields,actions:base.actions,branches,guards:r.guards});
  }
  return {writes,products,effects};
}

export function effectIdentity(resolved,kappa){
  const {writes,products,effects}=resolved;
  return kappa(Buffer.from(JSON.stringify([writes,products,names(effects).map(k=>[k,effects[k]])])));
}
