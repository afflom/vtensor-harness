import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as factors} from '../factors/verify.mjs';
import authority from '../../prism/factors/equivalence.json' with {type:'json'};
import manifest from '../../prism/qwen.json' with {type:'json'};
import reference from '../../prism/trunk.json' with {type:'json'};
import observations from '../../prism/placement/observations.json' with {type:'json'};

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const count=n=>assert(Number.isSafeInteger(n)&&n>=0);
export function validate(plan,coverage,pairs){
  assert.equal(plan.operands,reference.operands);
  assert.equal(plan.parts.length,manifest.shards.length);
  let total=0;
  for(const [i,{bytes,kappa,ranges}] of plan.parts.entries()){
    const shard=manifest.shards[i];
    assert.deepEqual([kappa,bytes],[shard.kappa,shard.bytes]);
    let cursor=0;
    for(const [a,b] of ranges){
      count(a);count(b);
      assert(cursor<=a&&a<b&&b<=bytes);
      total+=b-a;
      cursor=b;
    }
  }
  assert.equal(total,plan.counts.required.bytes);
  const {order,delivered}=observations.at(-1);
  assert.equal(coverage.order,order);
  const {costs,indexed}=coverage;
  assert.deepEqual(Object.keys(costs),['header',...Object.keys(plan.counts)]);
  for(const [kind,{unique,requested,frames}] of Object.entries(costs)){
    count(frames);count(unique);count(requested);
    assert(unique<=requested);
    if(kind!=='header')assert(unique<=plan.counts[kind].bytes);
  }
  assert.equal(costs.required.unique,total);
  assert.equal(indexed.reduce((n,p)=>n+p.requested,0),costs.conditional.requested);
  assert.equal(Object.values(costs).reduce((n,c)=>n+c.requested,0),delivered);
  assert.deepEqual(pairs.map(p=>p.target),['control','alias','alias','control']);
  const images=new Map();
  for(const p of pairs){
    assert.equal(p.root,manifest.root);
    assert.equal(p.verified,manifest.shards.reduce((n,s)=>n+s.bytes,0));
    assert.match(p.image,/^[0-9a-f]{64}$/);
    assert(p.elapsedMs>0&&Number.isFinite(p.elapsedMs));
    count(p.rchar);count(p.storage);
    assert.equal(images.get(p.target)??p.image,p.image);
    images.set(p.target,p.image);
    for(const sample of [p.initial,p.final]){
      const {pageBytes,presentBytes,fullPagesBytes}=sample;
      count(pageBytes);count(presentBytes);
      assert(pageBytes>0&&presentBytes%pageBytes===0&&presentBytes<=fullPagesBytes);
      let bytes=0;
      for(const [a,b] of plan.parts.flatMap(p=>p.ranges))
        bytes+=Math.max(0,Math.floor(b/pageBytes)-Math.ceil(a/pageBytes))*pageBytes;
      assert.equal(fullPagesBytes,bytes);
    }
  }
  assert.notEqual(images.get('alias'),images.get('control'));
}
export async function graph(dir){
  const plan=read(dir,'demand'),coverage=read(dir,'coverage'),pairs=read(dir,'pairs'),alias=read(dir,'realization');
  validate(plan,coverage,pairs);
  assert.equal(alias.plan,identity(plan));
  const steps=[];
  const add=(id,files,value,...requires)=>{
    const sources=files.map(f=>[f,identity(readFileSync(f,'utf8'))]);
    steps.push({id,requires,payloadKappa:identity({sources,value})});
    return id;
  };
  const input=add('binding',['native/residence/demand.mjs','tools/residence/compile.mjs'],[await factors('prism/factors'),plan]);
  const browser=add('loader',['tools/residence/browser.mjs','tools/residence/coverage.mjs'],coverage,input);
  const linux=add('alias',['native/residence/realize.mjs','tools/residence/build.sh','tools/residence/present.py',
    'tools/residence/trial.mjs'],[alias,pairs],input);
  add('observations',['tools/residence/reproduce.sh','tools/residence/verify.mjs','test/residence.test.mjs'],
    {order:coverage.order,root:manifest.root},browser,linux);
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export async function verify(dir){
  return check(await graph(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='check')await graph(dir);
  else {
    if(mode==='issue')writeRecord(join(dir,'equivalence.json'),await issue(await graph(dir)));
    console.log(await verify(dir));
  }
}
