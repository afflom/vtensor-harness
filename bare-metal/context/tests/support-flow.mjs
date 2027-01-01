// Recover the old physical image by address, independent of compiler
// imports. A semantic inverse alone cannot attest the new leaf bodies.
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {identity} from '../../../src/prism/intent.mjs';

export function invert(kappa,proof,recording,receipt,planning){
  const {evidence,bindings,projections}=proof;
  const matching=Object.keys(receipt.witness).filter(k=>receipt.witness[k]?.evidence===evidence);
  assert.equal(matching.length,1);
  const [relation]=matching;
  assert.deepEqual(receipt.witness[relation],proof);
  const candidates=readdirSync('checks').map(d=>'checks/'+d+'/').filter(d=>
    existsSync(d+'continuation.json')&&kappa(readFileSync(d+'continuation.json'))===evidence);
  assert.equal(candidates.length,1);
  const read=name=>JSON.parse(readFileSync(candidates[0]+name+'.json'));
  const before=read('continuation'),prior=read('recording');
  const artifacts={...receipt.artifacts},files={...recording},plan=structuredClone(planning);
  const digest=source=>kappa(Buffer.from(source));
  for(const [file,key] of Object.entries(projections)){
    const [,name]=/^\.local\/system\/(\w+)\.rs$/.exec(file);
    assert.equal(artifacts[file],key);
    assert.equal(digest(files[file]),key);
    assert.deepEqual(plan.artifacts[name],{address:key,bytes:Buffer.byteLength(files[file])});
    assert(!Object.hasOwn(before.artifacts,file));
    delete artifacts[file];delete plan.artifacts[name];delete files[file];
  }
  for(const [file,[old,current]] of Object.entries(bindings)){
    assert.equal(artifacts[file],current);
    assert.equal(digest(files[file]),current);
    assert.equal(before.artifacts[file],old);
    assert.notEqual(current,old);
    const body=Object.hasOwn(prior,file)?prior[file]:readFileSync(candidates[0]+file.split('/').at(-1),'utf8');
    const unit=/^\.local\/system\/(\w+)\.rs$/.exec(file);
    if(unit){
      assert.deepEqual(plan.artifacts[unit[1]],{address:current,bytes:Buffer.byteLength(files[file])});
      plan.artifacts[unit[1]]={address:old,bytes:Buffer.byteLength(body)};
    }
    assert.equal(digest(body),old);
    artifacts[file]=old;
    if(Object.hasOwn(prior,file))files[file]=body;
    else delete files[file];
  }
  const {[relation]:step,rule,...rest}=receipt.witness;
  assert.notEqual(before.witness.rule,rule);
  assert.notEqual(receipt.surfaceId,before.surfaceId);
  assert.deepEqual({...receipt,artifacts,surfaceId:before.surfaceId,
    witness:{...rest,rule:before.witness.rule}},before);
  assert.deepEqual(files,prior);
  assert.deepEqual(plan.artifacts,read('planning').artifacts);
  return {receipt:before,files,planning:plan};
}

// Compile the evidence dependency edges themselves from the observed
// support DAG. Slot consumers must reconstruct the exact lifetime table.
export function verifySupport(bind,model,receipt,admitted){
  const proof=model.execution.equivalence.substitutions.cohort;
  assert.deepEqual(proof,receipt.witness.cohort);
  const {key,manifest,types}=proof.price;
  const {steps,lifetimes,outputs}=manifest;
  assert.deepEqual(types,['flag']);
  assert.equal(outputs.length,types.length);
  const authority=bind('support.authority',{coefficient:proof.coefficient,
    predecessor:proof.evidence,bindings:proof.bindings,resolution:proof.resolution},[admitted]);
  // Symbolically reconstruct both inequalities. Keep each allocation
  // rounding boundary, rather than rounding an aggregate byte volume.
  const symbols=['rows','blocks','owners','absent','capacity','direct','construction'];
  const slots=Array(symbols.length).fill(authority);
  const uses=lifetimes.map(()=>[]);
  function consume(step){
    return (slot,index)=>{
      assert(Object.hasOwn(slots,slot));
      uses[slot].push({step,index});
      return slots[slot];
    };
  }
  steps.forEach(({key,operation,inputs,results,after},i)=>{
    assert.equal(after,null);
    assert.deepEqual(results,[slots.length]);
    const inputsAt=inputs.map(consume(i));
    symbols.push([operation,...inputs.map(slot=>symbols[slot])]);
    slots.push(bind('support.'+operation+'.'+slots.length,{key,inputs,results},[...new Set(inputsAt)]));
  });
  const result=outputs.map(consume(steps.length));
  assert.deepEqual(outputs.map(slot=>symbols[slot]),[
    ['both',['less',['work','construction','absent'],['work','direct',['product','rows','owners']]],
      ['fits',['add',['storage',['table','blocks'],'absent'],
        ['add',['link',['product','blocks','owners']],['view','owners']]],'capacity']]
  ]);
  assert.deepEqual(uses,lifetimes);
  assert(uses.every(u=>u.length));
  return bind('support.execute',{key,projections:proof.projections,lifetimes},result);
}

// Reconstruct the cut and price without running either compiler. A valid
// digest alone cannot justify the scope, ordered reduction or cost units.
export function verifyPlacement(bind,model,receipt,prior){
  const rule=model.execution.equivalence.substitutions.algebra;
  assert.deepEqual(rule,receipt.witness.algebra);
  const {graph:g,domain,activation,settlement,proof}=rule.contract;
  const {steps,ports,release}=g.graph.manifest;
  const [product,fold]=steps;
  assert.equal(steps.length,2);
  assert.equal(product.op,'multiply');
  assert.equal(fold.op,'sum');
  assert.deepEqual(product.args,ports.map(({slot})=>({slot})));
  assert.deepEqual(fold.args,[{step:product.step}]);
  assert.deepEqual(g.cut.reduce,fold.bound);
  assert.deepEqual(g.cut.release,release[fold.step]);
  assert.deepEqual(g.cut.release,[product.step]);
  const active=g.region.partition;
  const subset=(a,b)=>a.filter(i=>!b.includes(i));
  assert.deepEqual(g.cut.retained,subset(product.axes,active));
  assert.deepEqual(fold.axes,subset(product.axes,fold.bound));
  assert.deepEqual(ports.filter(p=>p.axes.some(a=>active.includes(a))).map(p=>p.slot),[g.cut.slot]);
  for(const scope of g.region.scopes)assert.deepEqual(scope.borrow.toReversed(),scope.drain);
  assert.deepEqual(g.intervals,[[-128*domain.width,127*domain.width],[0,domain.bound]]);
  assert.equal(g.cut.values,domain.bound+1);
  assert.equal(g.cut.origin,0);
  const limits=g.intervals[0];
  const expected=[1,domain.bound,domain.bound*domain.size].map(k=>limits.map(x=>String(x*k)));
  assert.deepEqual(proof.stages,expected);
  assert.equal(proof.bits,32);
  for(const value of expected.flat())assert.equal(BigInt.asIntN(proof.bits,BigInt(value)),BigInt(value));
  assert.equal(model.execution.activations.equations[activation].sums,'orderedSigned16');
  assert.deepEqual(model.execution.contractions.equations[settlement].transition.state.total,
    ['sub32','total',['mul32',['mul32','minimum','factor'],['round','correction']]]);
  const {prerequisites,relation,addresses}=rule.scope;
  assert.deepEqual(prerequisites,{activation,settlement,expression:g.key,domain,proof,
    pricing:rule.price.key,physical:['surface','workers','ticksPerSecond','directProducts','tableBytes','linkBytes'],
    axes:['wireFormat','sharedTraversal'],intervals:{
      build:'absent blocks',bind:'bound blocks',direct:'products',lookup:'products'}});
  assert.equal(relation,identity(prerequisites));
  assert.deepEqual(addresses,rule.contract.formats.map(format=>
    [false,true].map(shared=>identity({relation,format,shared}))));
  const owner=bind('finite.scope',{relation,prerequisites,addresses},[prior]);
  const target=bind('finite.interval',{domain,proof,activation,settlement},[owner]);
  const term=bind('finite.product',{ports,product,region:g.region,cut:g.cut},[target]);
  const total=bind('finite.ordered',{fold,release},[term]);
  const values=['owners','units','rows','missing','direct','indexed','link','prepare'];
  const nodes=values.map(()=>total);
  const manifest=rule.price.manifest;
  const uses=manifest.lifetimes.map(()=>[]);
  for(const [step,op] of manifest.steps.entries()){
    const {inputs,results,operation,after}=op;
    assert.equal(after,null);
    assert.deepEqual(results,[values.length]);
    const deps=inputs.map((i,index)=>{
      assert(i<nodes.length);
      uses[i].push({step,index});
      return nodes[i];
    });
    values.push([operation,...inputs.map(i=>values[i])]);
    nodes.push(bind('finite.price.'+step,op,[...new Set(deps)]));
  }
  assert.deepEqual(manifest.outputs,[values.length-1]);
  uses.at(-1).push({step:manifest.steps.length,index:0});
  assert.deepEqual(manifest.lifetimes,uses);
  assert(uses.every(list=>list.length));
  const bindings=['multiply','owners','units'],work=['multiply',bindings,'rows'];
  assert.deepEqual(values.at(-1),['less',['add',
    ['add',['quote','prepare',['multiply','missing','units']],['quote','link',bindings]],
    ['quote','indexed',work]],['quote','direct',work]]);
  return bind('finite.placement',{price:rule.price.key,evidence:rule.evidence,
    bindings:rule.bindings,projections:rule.projections},[nodes.at(-1)]);
}
