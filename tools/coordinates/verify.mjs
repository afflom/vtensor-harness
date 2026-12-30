import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {validate,verify as prior} from '../resolution/verify.mjs';
import {verify as delivery} from '../continuity/verify.mjs';
import bindings from '../../native/coordinates/bindings.json' with {type:'json'};

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
export function plan(dir){
  const {build}=read(dir,'result');
  const model=read(dir,'emission').validation.prismModel;
  const index=read(dir,'index'),views=read(dir,'views');
  const parent=read('prism/resolution','emission').validation.prismModel;
  validate(index,model,parent);
  const {coordinates}=model.facets.desiredState.execution.schedule;
  const {kernels}=coordinates;
  assert.equal(identity(kernels),coordinates.identity);
  const ports=items=>items.map(({operation,library})=>({operation,library}));
  assert.deepEqual(ports(kernels),ports(bindings));
  for(const {result,program,implementation} of kernels)
    for(const id of [result,program,implementation])assert.match(id,/^[a-f0-9]{64}$/);
  assert.equal(views.fixture,createHash('sha256').update(readFileSync('tools/coordinates/check.cpp')).digest('hex'));
  assert.equal(views.threads,index.threads);
  assert.deepEqual(views.measurements.map(x=>x.provider),[index.prior,index.current]);
  const [{digest,words}]=views.measurements[0].trials;
  assert.match(digest,/^blake3:[a-f0-9]{64}$/);
  assert(Number.isSafeInteger(words)&&words>0);
  for(const row of views.measurements)
    assert.deepEqual(row.trials,[1,views.threads].map(team=>({team,digest,words})));
  const steps=[];
  function add(id,data,...requires){
    steps.push({id,payloadKappa:identity(data),requires});
    return id;
  }
  const source=add('parent',prior('prism/resolution'));
  const imports=kernels.map(k=>add(k.library,k,source));
  const target=add('executable',{build,coordinates},...imports);
  const scores=add('index-comparison',index,source,target);
  const activations=add('activation-attention-comparison',views,source,target);
  add('delivery',delivery(dir),scores,activations);
  return {action:'create',initialCredits:build.credits,steps};
}
export function verify(dir){
  return check(plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  assert(action===undefined||action==='issue');
  if(action)writeRecord(join(dir,'equivalence.json'),await issue(plan(dir)));
  console.log(verify(dir));
}
