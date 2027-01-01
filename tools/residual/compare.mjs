// Keep the provider clocks, price law and promotion gate invariant across
// releases. Commit the observations before reversing workload order.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {prices} from './bind.mjs';
import {stalls} from './pressure.mjs';
import {compose} from './lower.mjs';
import {resolve} from '../column-domain/resolve.mjs';
import authority from '../../prism/linear-use/delivery.json' with {type:'json'};
import parent from '../../prism/linear-use/lifecycle.json' with {type:'json'};

const compare=await prices();
export const read=(dir,k)=>JSON.parse(readFileSync(join(dir,k+'.json')));
export const inputs=files=>files.map(file=>[file,identity(readFileSync(file,'utf8'))]);
export const tasks=['prefill','generation'];
const sample=dir=>Object.fromEntries(tasks.map(k=>[k,read(dir,k)]));
export function observe(dir,records){
  const selection=compare(dir,records);
  assert.equal(selection.control,parent.wasmSha256);
  const intervals=Object.fromEntries(tasks.map(k=>[k,records[k].map(stalls)]));
  return {...selection,intervals};
}
export function protocol(dir){
  const emission=read(dir,'emission');
  const projection=read(dir,'projection');
  const {proof}=compose(emission,projection);
  assert.deepEqual(proof,read(dir,'residual'));
  const runs=sample(dir),initial=observe(dir,runs);
  const files=inputs(['control.sh','lower.mjs','build.sh','measure.sh','bind.mjs','pressure.mjs','compare.mjs',
    'confirm.sh','scales.mjs','../column-domain/verify.mjs','../column-domain/settle.mjs',
    '../scaled/verify.mjs','../column-domain/resolve.mjs','../grid-index/trial.mjs',
    '../interleave/trial.mjs','../scaled/trial.mjs','../joins/promote.mjs'].map(k=>'tools/residual/'+k));
  return {action:'create',initialCredits:authority.checkpoint.credits,steps:[
    {id:'inherit',requires:[],payloadKappa:identity({authority,parent,files,emission,projection,proof})},
    {id:'observed',requires:['inherit'],payloadKappa:identity({runs,initial,rows:read(dir,'rows')})},
    {id:'confirm',requires:['observed'],payloadKappa:identity({order:tasks.toReversed(),
      conditions:['independent','combined'],clocks:['elapsedMs','wallMs']})}
  ]};
}
export function evaluate(dir){
  const commitment=check(protocol(dir),read(dir,'protocol'));
  const a=sample(dir),b=sample(join(dir,'confirmation')),all={};
  for(const k of tasks){
    assert.equal(a[k].length,b[k].length);
    all[k]=[...a[k],...b[k]];
  }
  const initial=observe(dir,a),independent=observe(dir,b),combined=observe(dir,all);
  const promote=independent.promote&&combined.promote;
  const selection={commitment,initial,independent,combined,promote,
    selected:promote?combined.candidate:combined.control};
  return {selection,decision:resolve(selection)};
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='seal'){
    const file=join(dir,'protocol.json');
    assert(!existsSync(file)&&!existsSync(join(dir,'confirmation')));
    const graph=protocol(dir),receipt=await issue(graph);
    console.log(check(graph,receipt));
    writeRecord(file,receipt);
  }else{
    const {selection,decision}=evaluate(dir);
    console.log(decision,selection.combined.observations);
  }
}
