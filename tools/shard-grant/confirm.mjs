import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {evaluate,rank} from './observe.mjs';
import authority from '../../prism/visit-price/equivalence.json' with {type:'json'};

const tasks=['generation','prefill'];
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const sample=dir=>Object.fromEntries(tasks.map(k=>[k,read(dir,k)]));
const operations={original:[],reverse:['original'],confirmation:['reverse']};
function envelope(digests){
  const steps=Object.entries(operations).map(([id,requires])=>{
    const payloadKappa=digests[id];
    assert.match(payloadKappa,/^blake3:[0-9a-f]{64}$/);
    return {id,requires,payloadKappa};
  });
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export function validate(input){
  const plan=envelope(Object.fromEntries(input.steps.map(s=>[s.id,s.payloadKappa])));
  assert.deepEqual(input,plan);
  return plan;
}
export function protocol(dir){
  const rows=sample(dir),lifecycle=read(dir,'lifecycle');
  const files=['confirm.mjs','confirm.sh','measure.sh','trial.mjs','views.mjs','lower.mjs','observe.mjs',
    '../visit-price/observe.mjs','../cut-price/observe.mjs','../settle/observe.mjs','../critical/observe.mjs',
    '../column-domain/settle.mjs','../column-domain/resolve.mjs','../joins/promote.mjs',
    'prices.mjs','../cut-price/lower.mjs','../../prism/obligations/support.mjs',
    '../../prism/obligations/overlap.mjs','../../prism/obligations/shard-grant.mjs','../../prism/obligations/family-grant.mjs','../family-grant/observe.mjs','../family-grant/views.mjs','../family-grant/lower.mjs','../../bare-metal/context/system/algebra.mjs'];
  const sources=files.map(k=>[k,identity(readFileSync(new URL(k,import.meta.url),'utf8'))]);
  return envelope({
    original:identity({rows,lifecycle,decision:evaluate(lifecycle,rows)}),
    reverse:identity({sources,tasks:tasks.toReversed()}),
    confirmation:identity({require:['independent','combined'],clocks:['elapsedMs','wallMs'],
      sensitivity:'omit each adjacent pair',sources})
  });
}
export function combined(first,second,candidate){
  const tasks=Object.keys(first);
  assert.deepEqual(tasks,Object.keys(second));
  const workloads=Object.fromEntries(tasks.map(k=>{
    const seen=new Set();
    assert.equal(first[k].length,second[k].length);
    return [k,[...first[k],...second[k]].map(r=>{
      const address=identity(r);
      assert(!seen.has(address),'Repeated launch');
      seen.add(address);
      const {elapsedMs,wallMs,readyMs}=r;
      for(const field of ['workers','routingWidth','verifiedBytes','verificationBytes','loaderBytes',
        'rowProofBytes','transportPeakBytes'])assert.equal(r[field],first[k][0][field],field);
      return {candidate:r.worker.workerSha256===candidate,elapsedMs,wallMs,readyMs};
    })];
  }));
  return rank(workloads);
}
export function bind(dir){
  const commitment=check(protocol(dir),read(dir,'protocol'));
  const lifecycle=read(dir,'lifecycle');
  const original=sample(dir),confirmation=sample(join(dir,'confirmation'));
  const initial=evaluate(lifecycle,original),independent=evaluate(lifecycle,confirmation);
  const {candidate,control}=initial;
  assert.equal(candidate,independent.candidate);
  assert.equal(control,independent.control);
  const all=combined(original,confirmation,candidate);
  const promote=independent.promote&&all.promote;
  return {commitment,initial,independent,combined:all,control,candidate,promote,
    selected:promote?candidate:control};
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(dir==='issue'){
    const graph=validate(JSON.parse(readFileSync(0,'utf8')));
    process.stdout.write(JSON.stringify(await issue(graph),null,2)+'\n');
  }else if(action==='prepare'){
    assert(!existsSync(join(dir,'confirmation'))&&!existsSync(join(dir,'protocol.json')));
    writeRecord(join(dir,'protocol-graph.json'),protocol(dir));
  }else if(action==='admit')console.log(check(protocol(dir),read(dir,'protocol')));
  else{
    const result=bind(dir);
    console.log(result.promote,result.selected);
    writeRecord(join(dir,'selection.json'),result);
  }
}
