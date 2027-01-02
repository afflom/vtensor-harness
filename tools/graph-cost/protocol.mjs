import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {fields} from './lower.mjs';
import {admit} from './admit.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {graph,read,sources} from '../headers/verify.mjs';
const inputs=['tools/graph-cost/lower.mjs','tools/graph-cost/build.sh','tools/graph-cost/probe.mjs',
  'tools/graph-cost/protocol.mjs','tools/graph-cost/qualify.sh','tools/quotient/build.sh',
  'tools/linear-use/build.sh','tools/cover/trial.mjs','tools/probe-browser.mjs',
  'tools/occupancy/probe.mjs','tools/coefficient-grant/probe.mjs','tools/grid-translation/probe.mjs'];
export const tasks=['prefill','stream'];

export async function seal(dir,key,plan,create){
  const path=join(dir,key+'.json');
  if(create){
    assert(!existsSync(path));
    const record=await issue(plan);
    check(plan,record);
    writeRecord(path,record);
  }
  return check(plan,read(dir,key));
}
export async function protocol(dir,create=false,platform){
  const observer=read(dir,'dispatch'),owner=read(dir,'owner');
  assert.deepEqual(observer.fields,fields);
  assert.deepEqual(owner.worker,prior.worker);
  assert.match(owner.wasm,/^[0-9a-f]{64}$/);
  assert.notEqual(owner.wasm,prior.wasmSha256);
  if(create)for(const task of tasks)assert(!existsSync(join(dir,task+'.json')));
  return seal(dir,'protocol',graph([
    ['permission',[],await admit(undefined,platform)],
    ['release',['permission'],{worker:prior.worker,wasm:prior.wasmSha256}],
    ['compiler',[],sources(inputs)],
    ['instrument',['release','compiler'],{owner,observer}],
    ['qualify',['instrument'],{tasks,reference:tasks.map(task=>read('prism/ordered',task)),
      constraints:['owner intervals','nested gather','joined outputs','routed products','content boundary'],release:false}]
  ]),create);
}
if(import.meta.main)console.log(await protocol(process.argv[2],true));
