// Qualify changes to private coefficient storage against the same complete
// launches, independent workload reversal and compiled Desktop price law.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {observe,read,tasks,inputs} from '../residual/compare.mjs';
import {resolve} from '../column-domain/resolve.mjs';
import {lower} from './lower.mjs';
import authority from '../../prism/rank-layout/equivalence.json' with {type:'json'};

const sample=dir=>Object.fromEntries(tasks.map(k=>[k,read(dir,k)]));
const source=names=>inputs(names.map(file=>'tools/interchange/'+file));
export function protocol(dir){
  const emission=read(dir,'emission');
  const {proof}=lower(emission);
  const {rows:target,...loan}=read(dir,'loan');assert.deepEqual(proof,loan);assert.match(target,/^blake3:[0-9a-f]{64}$/);
  const runs=sample(dir),initial=observe(dir,runs);
  const files=source(['lower.mjs','build.sh','measure.sh','linked.mjs','witness.sh','witness.mjs','../strip/lower.mjs','../residual/scales.mjs','../linear-use/scales.mjs','../column-domain/rows.mjs','confirm.sh','compare.mjs',
    '../residual/control.sh','../residual/bind.mjs','../residual/pressure.mjs','../residual/compare.mjs',
    '../column-domain/verify.mjs','../column-domain/settle.mjs','../column-domain/resolve.mjs',
    '../scaled/verify.mjs','../scaled/rows.mjs','../grid-index/trial.mjs','../interleave/trial.mjs',
    '../scaled/trial.mjs','../joins/promote.mjs','../loan/lower.mjs','../../prism/obligations/interchange.mjs','../../prism/obligations/loan.mjs']);
  return {action:'create',initialCredits:authority.checkpoint.credits,steps:[
    {id:'layout',requires:[],payloadKappa:identity({authority,files,emission,proof,target,projection:read(dir,'projection')})},
    {id:'linked',requires:['layout'],payloadKappa:identity({rows:read(dir,'rows'),scales:read(dir,'scales'),shared:read(dir,'shared'),linked:read(dir,'instructions'),control:read(dir,'witness'),candidate:read(dir,'target-witness')})},
    {id:'observed',requires:['linked'],payloadKappa:identity({runs,initial})},
    {id:'confirm',requires:['observed'],payloadKappa:identity({order:tasks.toReversed(),
      conditions:['independent','combined'],clocks:['elapsedMs','wallMs']})}
  ]};
}
export function evaluate(dir){
  const commitment=check(protocol(dir),read(dir,'protocol'));
  const a=sample(dir),b=sample(join(dir,'confirmation'));
  const all={};
  for(const k of tasks){
    assert.equal(a[k].length,b[k].length);
    all[k]=[...a[k],...b[k]];
  }
  const initial=observe(dir,a),independent=observe(dir,b),combined=observe(dir,all);
  const promote=independent.promote&&combined.promote;
  const selection={commitment,initial,independent,combined,promote,selected:promote?combined.candidate:combined.control};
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
