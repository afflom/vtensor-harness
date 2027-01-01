// Recover the old physical image by address, independent of compiler
// imports. A semantic inverse alone cannot attest the new leaf bodies.
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';

export function invert(kappa,proof,recording,receipt,planning){
  const {evidence,bindings,projections}=proof;
  assert.deepEqual(receipt.witness.cohort,proof);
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
    const body=readFileSync(candidates[0]+file.split('/').at(-1),'utf8');
    assert.equal(digest(body),old);
    artifacts[file]=old;
    if(Object.hasOwn(prior,file))files[file]=body;
    else delete files[file];
  }
  const {cohort,rule,...rest}=receipt.witness;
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
