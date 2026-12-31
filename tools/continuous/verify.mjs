import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {proveBarrier} from './barrier.mjs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {hostPair} from '../stream/verify.mjs';
import {verify as prior} from '../subwords/verify.mjs';
import {deployed} from '../equations/verify.mjs';
import previous from '../../prism/subwords/emission.json' with {type:'json'};
import catalog from '../../prism/experts.json' with {type:'json'};
import {dictionary} from '../../native/continuous/model.mjs';
import {encode} from '../../native/continuous/lower.mjs';
import {lower} from './site.mjs';
import {current} from './check-site.mjs';

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));
const count=n=>Number.isSafeInteger(n)&&n>=0;
export function coordinates(){
  const {bytes,source}=encode(dictionary);
  let cursor=0;
  for(const [shard,file] of catalog.shards.entries()){
    for(const {name,start,stride,leaves} of file.entries){
      const entry=dictionary.lookup(name);
      assert.deepEqual([entry.shard,entry.start,entry.stride],[shard,start,stride]);
      const raw=Buffer.from(leaves,'base64');
      assert.deepEqual(bytes.subarray(cursor,cursor+raw.length),raw);
      cursor+=raw.length;
      for(let i=0;i<entry.units;i++){
        const pos=i*dictionary.width;
        assert.equal(entry.leaf(i),'blake3:'+raw.toString('hex',pos,pos+dictionary.width));
      }
    }
  }
  assert.equal(cursor,bytes.length);
  return {binary:kappa(bytes),source:identity(source),dictionary:dictionary.key,
    bytes:cursor,coordinates:cursor/dictionary.width};
}
export async function plan(dir,artifact){
  const {linux,web,browser,checks,add,finish}=hostPair(dir,'continuous',previous,artifact);
  const ordered=coordinates();
  const {output,...proof}=linux;
  assert.equal(identity(proof),output);
  for(const [key,value] of Object.entries(ordered))assert.equal(linux[key],value);
  const {compiled,...binding}=await lower();
  assert.deepEqual(browser.binding,binding);
  assert.deepEqual(web,{...binding,contract:linux.contract});
  assert.equal(checks.backend,read(dir,'emission').validation.prismModel.facets.desiredState.runtime.native.providerSha256);
  assert(count(checks.offset));
  assert.equal(checks.site[Object.keys(checks.site).find(f=>f.endsWith('.wasm'))],browser.wasmSha256);
  if(artifact)assert.deepEqual(current(),checks.site);
  assert(checks.barrier.orders>0&&checks.barrier.rejected>0);
  let reuse=0,derivations=0,elapsed=0;
  for(const r of Object.values(browser.runs)){
    assert([r.viewDerivations,r.viewReuses,r.leafReads,r.localMicros,r.hashMicros].every(count));
    assert(r.viewReuses+r.viewDerivations>=r.leafReads);
    reuse+=r.viewReuses;
    derivations+=r.viewDerivations;
    elapsed+=r.elapsedMs;
  }
  assert(reuse>0&&derivations>0&&browser.wallMs>=elapsed);
  const root=add('admitted-equations',prior('prism/subwords'));
  const bind=add('checkpoint-coordinates',[ordered,...['dictionary','model','lower'].map(
    key=>source('native/continuous/'+key+'.mjs'))],root);
  const embedded=add('mapped-operands',[checks,linux,source('native/continuous/lower.sh'),
    ...['prepare.mjs','build.sh','bind.mjs','channels.mjs','barrier.mjs'].map(f=>source('tools/continuous/'+f))],bind);
  const views=add('generation-bound-views',[binding,derivations,reuse,
    ...['browser','views','site','measure','verify','check-site'].map(k=>source('tools/continuous/'+k+'.mjs'))],bind);
  return finish(add('independent-payload-checks',browser.worker,embedded,views));
}
export async function verify(dir){
  return check(await plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,backend,tree]=process.argv.slice(2);
  if(backend){
    const linux=read(dir,'emission').validation.prismModel.facets.desiredState.execution.schedule.continuous;
    const so=readFileSync(backend);
    const {bytes}=encode(dictionary);
    const offset=so.indexOf(bytes);
    assert(offset>=0&&offset===so.lastIndexOf(bytes));
    const barrier=proveBarrier(readFileSync(join(tree,'src/host/llama-server.mjs'),'utf8'));
    const checks={offset,barrier,site:current(),backend:createHash('sha256').update(so).digest('hex')};
    writeRecord(join(dir,'numerical.json'),{linux,browser:{contract:linux.contract,...read(dir,'browser').binding},checks});
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,deployed())));
  }
  console.log(await verify(dir));
}
