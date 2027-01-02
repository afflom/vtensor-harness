import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {select} from '../column-domain/settle.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {account,evaluate} from './observe.mjs';
import baseline from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import authority from '../../prism/visit-price/equivalence.json' with {type:'json'};

const tasks=['generation','prefill'];
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
function block(dir,order){
  const sample=read(dir,'lifecycle');
  const first=order==='forward';
  return Object.fromEntries(tasks.map(task=>{
    const lines=readFileSync(join(dir,order+'-'+task+'.jsonl'),'utf8').trim().split('\n');
    const rows=lines.map(line=>JSON.parse(line));
    const pair=[first,!first];
    const expected=[...pair,...pair.toReversed()];
    assert.equal(rows.length,expected.length);
    for(const [i,r] of rows.entries()){
      const target=expected[i]?sample:baseline;
      const run=target.runs[task==='generation'?'trial':task];
      assert.deepEqual(r.worker,target.worker);
      assert.deepEqual(r.scores,run.scores);
      assert.deepEqual(r.usage,run.usage);
      assert.equal(r.pins.routeMacs,run.pins.routeMacs);
      account(r.pins,expected[i]);
    }
    return [task,rows];
  }));
}
function price(rows,hash){
  const workloads=Object.fromEntries(tasks.map(task=>[task,rows[task].map(r=>({
    candidate:r.worker.workerSha256===hash,elapsedMs:r.elapsedMs,readyMs:r.readyMs,wallMs:r.wallMs
  }))]));
  return select(workloads);
}
export function protocol(dir){
  const rows=block(dir,'forward'),lifecycle=read(dir,'lifecycle');
  const files=['confirm.mjs','confirm.sh','measure.sh','trial.mjs','lower.mjs','observe.mjs',
    '../column-domain/settle.mjs','../column-domain/resolve.mjs','../visit-price/observe.mjs',
    '../../prism/obligations/destination.mjs','../../bare-metal/context/system/algebra.mjs'];
  const sources=files.map(k=>[k,identity(readFileSync(new URL(k,import.meta.url),'utf8'))]);
  const steps=[];
  const add=(id,payload)=>steps.push({id,requires:steps.slice(-1).map(s=>s.id),payloadKappa:identity(payload)});
  add('original',{rows,lifecycle,price:price(rows,lifecycle.worker.workerSha256)});
  add('reverse',{sources,tasks:tasks.toReversed(),order:'mirror'});
  add('confirmation',{clocks:['elapsedMs','wallMs'],require:['independent','combined','omit each adjacent pair']});
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export function decide(dir){
  const commitment=check(protocol(dir),read(dir,'protocol'));
  const sample=read(dir,'lifecycle'),first=block(dir,'forward'),last=block(dir,'mirror');
  const rows=Object.fromEntries(tasks.map(k=>[k,[...first[k],...last[k]]]));
  const full=evaluate(sample,rows);
  const {candidate,control}=full;
  const initial=price(first,candidate),independent=price(last,candidate);
  const checks={independent:independent.observations,combined:full.observations};
  for(const [task,cases] of Object.entries(full.withheld))
    cases.forEach((trial,i)=>checks[task+'-without-'+i]=trial);
  const gate=compileGate(checks)(checks);
  assert.equal(gate.eligible,independent.promote&&full.promote);
  return {commitment,initial:initial.observations,independent:independent.observations,
    combined:full.observations,gate,control,candidate,selected:gate.eligible?candidate:control};
}
if(import.meta.main){
  const [dir,op]=process.argv.slice(2);
  if(op==='prepare'){
    for(const k of tasks)assert(!existsSync(join(dir,'mirror-'+k+'.jsonl')));
    writeRecord(join(dir,'protocol-graph.json'),protocol(dir));
  }else if(op==='admit')console.log(check(protocol(dir),read(dir,'protocol')));
  else{
    assert.equal(op,'decide');
    writeRecord(join(dir,'selection.json'),decide(dir));
  }
}
